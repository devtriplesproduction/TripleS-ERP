'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { LedgerAccount, AccountType, ACCOUNT_TYPES } from '@/types/accounting'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { LedgerAccountModal } from './LedgerAccountModal'
import { toggleLedgerAccountStatusAction } from '@/lib/actions/accounting'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  FileText,
  Edit2,
  Power,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Building2,
  ShieldAlert,
  Wallet,
} from 'lucide-react'

interface LedgerAccountListProps {
  initialAccounts: LedgerAccount[]
}

export function LedgerAccountList({ initialAccounts }: LedgerAccountListProps) {
  const [accounts, setAccounts] = useState<LedgerAccount[]>(initialAccounts)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedType, setSelectedType] = useState<string>('ALL')
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL')

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [accountToEdit, setAccountToEdit] = useState<LedgerAccount | null>(null)
  const [isTogglingId, setIsTogglingId] = useState<string | null>(null)

  // Financial summary calculations
  const summaries = useMemo(() => {
    let assets = 0
    let liabilities = 0
    let equity = 0
    let revenue = 0
    let expenses = 0

    for (const a of accounts) {
      if (a.status === 'Inactive') continue
      const bal = a.current_balance || 0
      switch (a.account_type) {
        case 'Asset':
          assets += bal
          break
        case 'Liability':
          liabilities += bal
          break
        case 'Equity':
          equity += bal
          break
        case 'Income':
          revenue += bal
          break
        case 'Expense':
          expenses += bal
          break
      }
    }

    return {
      assets: Math.round(assets * 100) / 100,
      liabilities: Math.round(liabilities * 100) / 100,
      equity: Math.round(equity * 100) / 100,
      revenue: Math.round(revenue * 100) / 100,
      expenses: Math.round(expenses * 100) / 100,
    }
  }, [accounts])

  // Filter accounts
  const filteredAccounts = useMemo(() => {
    return accounts.filter((account) => {
      if (selectedType !== 'ALL' && account.account_type !== selectedType) {
        return false
      }
      if (selectedStatus !== 'ALL' && account.status !== selectedStatus) {
        return false
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchesCode = account.account_code.toLowerCase().includes(q)
        const matchesName = account.account_name.toLowerCase().includes(q)
        const matchesDesc = (account.description || '').toLowerCase().includes(q)
        if (!matchesCode && !matchesName && !matchesDesc) return false
      }
      return true
    })
  }, [accounts, selectedType, selectedStatus, searchQuery])

  const handleToggleStatus = async (account: LedgerAccount) => {
    setIsTogglingId(account.id)
    try {
      const res = await toggleLedgerAccountStatusAction(account.id)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to toggle account status')
        return
      }

      setAccounts((prev) =>
        prev.map((a) => (a.id === account.id ? res.data! : a))
      )
      toast.success(
        `Account ${account.account_code} marked as ${res.data.status}`
      )
    } catch (err: any) {
      toast.error(err.message || 'Error toggling account status')
    } finally {
      setIsTogglingId(null)
    }
  }

  const getTypeBadgeClass = (type: AccountType) => {
    switch (type) {
      case 'Asset':
        return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
      case 'Liability':
        return 'bg-amber-500/10 text-amber-500 border-amber-500/20'
      case 'Equity':
        return 'bg-purple-500/10 text-purple-500 border-purple-500/20'
      case 'Income':
        return 'bg-blue-500/10 text-blue-500 border-blue-500/20'
      case 'Expense':
        return 'bg-rose-500/10 text-rose-500 border-rose-500/20'
      default:
        return 'bg-secondary text-secondary-foreground'
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chart of Accounts"
        subtitle="General ledger accounts and balance tracking"
        actions={
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setAccountToEdit(null)
                setIsModalOpen(true)
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="w-4 h-4 mr-2" />
              New Account
            </Button>
          </div>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Total Assets</span>
              <Building2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-emerald-500">
              {formatCurrency(summaries.assets)}
            </div>
            <span className="text-[11px] text-muted-foreground">Debit Normal</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Liabilities</span>
              <ShieldAlert className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-amber-500">
              {formatCurrency(summaries.liabilities)}
            </div>
            <span className="text-[11px] text-muted-foreground">Credit Normal</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Equity</span>
              <Wallet className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-purple-500">
              {formatCurrency(summaries.equity)}
            </div>
            <span className="text-[11px] text-muted-foreground">Credit Normal</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Total Revenue</span>
              <TrendingUp className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-blue-500">
              {formatCurrency(summaries.revenue)}
            </div>
            <span className="text-[11px] text-muted-foreground">Income Accounts</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border col-span-2 md:col-span-1">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Total Expenses</span>
              <TrendingDown className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-rose-500">
              {formatCurrency(summaries.expenses)}
            </div>
            <span className="text-[11px] text-muted-foreground">Expense Accounts</span>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by code, account name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>

        <div className="flex items-center gap-2">
          <Select value={selectedType} onValueChange={(val) => setSelectedType(val || 'ALL')}>
            <SelectTrigger className="w-[140px] bg-card border-border">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Types</SelectItem>
              {ACCOUNT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={selectedStatus} onValueChange={(val) => setSelectedStatus(val || 'ALL')}>
            <SelectTrigger className="w-[130px] bg-card border-border">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Status</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Accounts Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-[100px] font-semibold">Code</TableHead>
              <TableHead className="font-semibold">Account Name</TableHead>
              <TableHead className="w-[120px] font-semibold">Type</TableHead>
              <TableHead className="w-[140px] text-right font-semibold">Opening Balance</TableHead>
              <TableHead className="w-[150px] text-right font-semibold">Current Balance</TableHead>
              <TableHead className="w-[100px] text-center font-semibold">Status</TableHead>
              <TableHead className="w-[140px] text-right font-semibold">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAccounts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <BookOpen className="w-8 h-8 text-muted-foreground/50" />
                    <p>No ledger accounts found matching your filters.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredAccounts.map((account) => (
                <TableRow key={account.id} className="border-border hover:bg-muted/40 transition-colors">
                  <TableCell className="font-mono text-xs font-semibold text-primary">
                    {account.account_code}
                  </TableCell>
                  <TableCell>
                    <div>
                      <div className="font-medium text-foreground">{account.account_name}</div>
                      {account.description && (
                        <div className="text-xs text-muted-foreground line-clamp-1">
                          {account.description}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn('text-xs font-medium', getTypeBadgeClass(account.account_type))}>
                      {account.account_type}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {formatCurrency(account.opening_balance)}
                    <span className="text-[10px] text-muted-foreground ml-1">
                      ({account.opening_balance_type === 'Debit' ? 'Dr' : 'Cr'})
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm font-semibold">
                    {formatCurrency(account.current_balance)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[11px]',
                        account.status === 'Active'
                          ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                          : 'bg-muted text-muted-foreground border-border'
                      )}
                    >
                      {account.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Link href={`/accounting/ledger-accounts/${account.id}`}>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 hover:text-primary hover:bg-primary/10"
                          title="View Running Ledger"
                        >
                          <ArrowRight className="w-4 h-4" />
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-foreground hover:bg-muted"
                        title="Edit Account"
                        onClick={() => {
                          setAccountToEdit(account)
                          setIsModalOpen(true)
                        }}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-destructive hover:bg-destructive/10"
                        title={account.status === 'Active' ? 'Deactivate Account' : 'Activate Account'}
                        disabled={isTogglingId === account.id}
                        onClick={() => handleToggleStatus(account)}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <LedgerAccountModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setAccountToEdit(null)
        }}
        accountToEdit={accountToEdit}
        existingAccounts={accounts}
        onSuccess={(updatedAccount) => {
          setAccounts((prev) => {
            const exists = prev.some((a) => a.id === updatedAccount.id)
            if (exists) {
              return prev.map((a) => (a.id === updatedAccount.id ? updatedAccount : a))
            }
            return [...prev, updatedAccount].sort((a, b) =>
              a.account_code.localeCompare(b.account_code)
            )
          })
        }}
      />
    </div>
  )
}
