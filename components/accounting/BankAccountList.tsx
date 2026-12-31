'use client'

import { useState, useMemo } from 'react'
import { BankAccount, BankAccountStatus } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { BankAccountModal } from './BankAccountModal'
import {
  getBankAccounts,
  getBankAccountTransactionsAction,
  toggleBankAccountStatusAction,
  deleteBankAccountAction,
  type BankAccountLedgerEntry,
} from '@/lib/actions/accounting'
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
  Wallet,
  CheckCircle2,
  Copy,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  Loader2,
} from 'lucide-react'

interface BankAccountListProps {
  initialAccounts: BankAccount[]
}

export function BankAccountList({ initialAccounts }: BankAccountListProps) {
  const [accounts, setAccounts] = useState<BankAccount[]>(initialAccounts)
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL')

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [accountToEdit, setAccountToEdit] = useState<BankAccount | null>(null)

  // Ledger / Transactions modal state
  const [ledgerAccount, setLedgerAccount] = useState<BankAccount | null>(null)
  const [ledgerEntries, setLedgerEntries] = useState<BankAccountLedgerEntry[]>([])
  const [isLoadingLedger, setIsLoadingLedger] = useState(false)
  const [ledgerPage, setLedgerPage] = useState(1)
  const LEDGER_PAGE_SIZE = 10

  // Delete modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const refreshAccounts = async () => {
    const res = await getBankAccounts()
    if (res.success && res.data) {
      setAccounts(res.data)
    }
  }

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return accounts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false
      if (!q) return true
      return (
        a.account_name.toLowerCase().includes(q) ||
        a.bank_name.toLowerCase().includes(q) ||
        (a.account_number || '').toLowerCase().includes(q) ||
        (a.ifsc_code || '').toLowerCase().includes(q)
      )
    })
  }, [accounts, search, statusFilter])

  const openLedgerModal = async (acc: BankAccount) => {
    setLedgerAccount(acc)
    setLedgerPage(1)
    setIsLoadingLedger(true)
    try {
      const res = await getBankAccountTransactionsAction(acc.id)
      if (res.success && res.data) {
        setLedgerEntries(res.data)
      } else {
        setLedgerEntries([])
      }
    } finally {
      setIsLoadingLedger(false)
    }
  }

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
        setIsDeleteModalOpen(false)
        setDeletingId(null)
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting account.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-10">
      <PageHeader
        title="Bank & Cash Accounts"
        subtitle="Track bank accounts and cash reserves"
        icon={Building2}
        actions={
          <Button
            onClick={handleOpenCreate}
            className="w-full sm:w-auto rounded-md h-9 px-4 text-xs font-semibold"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Bank Account
          </Button>
        }
      />

      {/* Overview Cards - Compact small box size matching existing system */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full">
        {/* TOTAL RESERVES */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all py-0 gap-0 [--card-spacing:0px]">
          <CardContent className="p-3 sm:p-3.5 flex items-start justify-between gap-1.5">
            <div className="space-y-0.5 min-w-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Total Reserves
              </span>
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono truncate">
                {formatCurrency(totalBalance)}
              </h3>
              <p className="hidden sm:block text-[10px] text-muted-foreground">
                Across all active accounts
              </p>
            </div>
            <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0 border border-primary/20">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </CardContent>
        </Card>

        {/* ACTIVE ACCOUNTS */}
        <Card className="rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all py-0 gap-0 [--card-spacing:0px]">
          <CardContent className="p-3 sm:p-3.5 flex items-start justify-between gap-1.5">
            <div className="space-y-0.5 min-w-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Active Accounts
              </span>
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground font-mono truncate">
                {activeAccountsCount} Accounts
              </h3>
              <p className="hidden sm:block text-[10px] text-muted-foreground">
                Ready for posting
              </p>
            </div>
            <div className="p-1.5 rounded-lg bg-muted/60 text-muted-foreground shrink-0 border border-border/60">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </CardContent>
        </Card>

        {/* SECURITY PROTECTION */}
        <Card className="col-span-2 sm:col-span-1 rounded-xl border border-border bg-card shadow-xs hover:border-foreground/30 transition-all py-0 gap-0 [--card-spacing:0px]">
          <CardContent className="p-3 sm:p-3.5 flex items-center sm:items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block truncate">
                Security Protection
              </span>
              <h3 className="text-sm sm:text-lg font-bold tracking-tight text-foreground font-mono">
                {isAllRevealed ? 'All Revealed' : `${maskedAccountsCount} / ${totalAccountsCount} Masked`}
              </h3>
              <p className="hidden sm:block text-[10px] text-muted-foreground">
                {isAllRevealed ? 'Full numbers visible' : 'Click 👁 to reveal'}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleRevealAll}
              className="p-1.5 rounded-lg bg-muted/60 text-muted-foreground hover:text-foreground shrink-0 border border-border/60 transition-colors cursor-pointer"
              title={isAllRevealed ? 'Mask all account numbers' : 'Reveal all account numbers'}
            >
              {isAllRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Search & Status Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-2.5 sm:p-3 rounded-xl border border-border shadow-xs">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search banks..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="inline-flex items-center h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
          {(['ALL', 'Active', 'Inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'inline-flex items-center h-full px-3 rounded-md text-xs font-semibold transition-all cursor-pointer',
                statusFilter === st
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {st === 'ALL'
                ? `All (${accounts.length})`
                : st === 'Active'
                  ? `Active (${activeAccountsCount})`
                  : `Inactive (${accounts.length - activeAccountsCount})`}
            </button>
          ))}
        </div>
      </div>

      {/* Account Cards Grid - Small compact boxes with edit icon button on top without text */}
      {filteredAccounts.length === 0 ? (
        <Card className="rounded-xl border border-border bg-card shadow-xs p-6 text-center">
          <Building2 className="w-7 h-7 text-muted-foreground/50 mx-auto mb-1.5" />
          <p className="text-xs sm:text-sm font-semibold text-foreground">No bank accounts found</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Click &quot;Add Bank Account&quot; to add a corporate bank or cash account.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredAccounts.map((acc) => {
            const isRevealed = !!revealedIds[acc.id]

            return (
              <Card
                key={acc.id}
                onClick={() => openLedgerModal(acc)}
                className={cn(
                  "rounded-xl border bg-card shadow-xs hover:border-foreground/30 transition-all duration-200 py-0 gap-0 [--card-spacing:0px] cursor-pointer",
                  acc.status === 'Active'
                    ? 'border-border'
                    : 'border-border/40 opacity-75 bg-muted/20'
                )}
              >
                {/* Compact Card Header with Top Edit Icon Button (No Text) */}
                <CardHeader className="p-3 pb-2 border-b border-border/40 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[9px] font-semibold px-2 py-0.5 rounded-full border shrink-0",
                        acc.status === 'Active'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-border bg-muted/40 text-muted-foreground'
                      )}
                    >
                      {acc.status}
                    </Badge>

                    {/* Top Edit and Delete Icon Buttons */}
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleOpenEdit(acc)}
                        className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                        title="Edit Account"
                      >
                        <Edit2 className="w-3 h-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleOpenDelete(acc.id)}
                        className="h-6 w-6 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Delete Account"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-foreground/80 shrink-0" />
                      <CardTitle className="text-xs sm:text-sm font-semibold text-foreground tracking-tight truncate">
                        {acc.account_name}
                      </CardTitle>
                    </div>
                    <CardDescription className="text-[11px] text-muted-foreground truncate">
                      {acc.bank_name}{acc.branch ? ` · ${acc.branch}` : ''}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="p-3 pt-2 space-y-2">
                  {/* Account Number with Mask / Reveal - Small Compact Box */}
                  <div className="p-1.5 px-2.5 rounded-md bg-muted/30 border border-border/50 flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-[9px] uppercase font-semibold text-muted-foreground tracking-wider">
                        Account Number
                      </p>
                      <p className="font-mono text-xs font-semibold text-foreground tracking-wide mt-0.5 truncate">
                        {maskAccountNumber(acc.account_number, isRevealed)}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleMask(acc.id)}
                        className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title={isRevealed ? 'Mask number' : 'Reveal number'}
                      >
                        {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(acc.account_number)}
                        className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title="Copy account number"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Details Grid */}
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    <div className="min-w-0">
                      <span className="text-[9px] text-muted-foreground uppercase font-semibold tracking-wider block">Type</span>
                      <p className="font-medium text-foreground text-xs truncate mt-0.5">{acc.account_type}</p>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[9px] text-muted-foreground uppercase font-semibold tracking-wider block">IFSC / Code</span>
                      <p className="font-mono font-medium text-foreground text-xs truncate mt-0.5">{acc.ifsc_code || '—'}</p>
                    </div>
                  </div>

                  {/* Balance display */}
                  <div className="pt-1.5 border-t border-border/40 flex items-end justify-between">
                    <div>
                      <span className="text-[9px] text-muted-foreground uppercase font-semibold tracking-wider block">Current Balance</span>
                      <p className="text-sm sm:text-base font-bold text-foreground tracking-tight font-mono mt-0.5">
                        {formatCurrency(acc.current_balance)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] text-muted-foreground uppercase font-medium block">Opening</span>
                      <p className="text-[11px] font-medium font-mono text-muted-foreground mt-0.5">
                        {formatCurrency(acc.opening_balance)}
                      </p>
                    </div>
                  </div>

                  {/* Quick Toggle Status */}
                  <div
                    className="pt-1.5 border-t border-border/40 flex items-center justify-between"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => handleToggleStatus(acc)}
                      className="text-[10px] h-6 px-1.5 text-muted-foreground hover:text-foreground rounded-md"
                    >
                      <Power className={`w-2.5 h-2.5 mr-1 ${acc.status === 'Active' ? 'text-amber-500' : 'text-emerald-500'}`} />
                      {acc.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => openLedgerModal(acc)}
                      className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      View Ledger →
                    </button>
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
        onSuccess={refreshAccounts}
        accountToEdit={accountToEdit}
      />

      {/* Bank Account Ledger / Transactions Modal */}
      <Dialog open={Boolean(ledgerAccount)} onOpenChange={(op) => !op && setLedgerAccount(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[88dvh] flex flex-col bg-card border-border rounded-2xl gap-4 p-5 sm:p-6">
          <DialogHeader className="!static !pb-0">
            <div className="flex items-center justify-between gap-3 pr-8">
              <div>
                <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                  Account Ledger
                </p>
                <DialogTitle className="text-lg font-bold">
                  {ledgerAccount?.account_name}
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {ledgerAccount?.bank_name} • Current Balance:{' '}
                  <span className="font-mono font-bold text-foreground">
                    {formatCurrency(ledgerAccount?.current_balance || 0)}
                  </span>
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-border bg-background/40">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="text-xs font-semibold text-muted-foreground pl-4">Date</TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">Source</TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">Party</TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">Description</TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">Mode</TableHead>
                  <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-4">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoadingLedger ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin inline mr-2" />
                      Loading transactions...
                    </TableCell>
                  </TableRow>
                ) : ledgerEntries.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                      No transactions linked to this bank account yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  ledgerEntries
                    .slice((ledgerPage - 1) * LEDGER_PAGE_SIZE, ledgerPage * LEDGER_PAGE_SIZE)
                    .map((entry) => (
                      <TableRow key={`${entry.source}-${entry.id}`} className="border-border hover:bg-muted/30">
                        <TableCell className="text-xs text-muted-foreground pl-4 whitespace-nowrap">
                          {String(entry.date).slice(0, 10)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-semibold',
                              entry.type === 'INFLOW'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            )}
                          >
                            {entry.type === 'INFLOW' ? (
                              <ArrowDownLeft className="h-2.5 w-2.5 mr-1" />
                            ) : (
                              <ArrowUpRight className="h-2.5 w-2.5 mr-1" />
                            )}
                            {entry.source}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-medium text-foreground max-w-[140px] truncate">
                          {entry.party}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                          {entry.description}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground whitespace-nowrap">
                          {entry.payment_method}
                        </TableCell>
                        <TableCell
                          className={cn(
                            'text-right font-mono font-bold text-xs pr-4 whitespace-nowrap',
                            entry.type === 'INFLOW'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {entry.type === 'INFLOW' ? '+' : '-'}₹
                          {entry.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    ))
                )}
              </TableBody>
            </Table>
          </div>

          <Pagination
            total={ledgerEntries.length}
            page={ledgerPage}
            pageSize={LEDGER_PAGE_SIZE}
            onPageChange={setLedgerPage}
            itemLabel="transactions"
          />
        </DialogContent>
      </Dialog>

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
