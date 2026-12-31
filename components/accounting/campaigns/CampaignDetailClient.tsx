'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import {
  ArrowLeft,
  Pencil,
  Plus,
  Trash2,
  Search,
  Plane,
  Building2,
  UtensilsCrossed,
  Package,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Dropdown } from '@/components/ui/Dropdown'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { Pagination } from '@/components/ui/pagination'
import { CampaignModal } from './CampaignModal'
import { CampaignExpenseModal } from './CampaignExpenseModal'
import { CategoryOverviewModal } from './CategoryOverviewModal'
import {
  getCampaignDetailAction,
  deleteCampaignExpenseAction,
} from '@/lib/actions/accounting-campaigns'
import {
  CAMPAIGN_CATEGORY_LABELS,
  CAMPAIGN_PAYMENT_METHOD_LABELS,
  type AccountingCampaignExpense,
  type CampaignDetailPayload,
  type CampaignExpenseCategory,
  type CampaignStatus,
} from '@/types/accounting-campaigns'

interface CampaignDetailClientProps {
  initialData: CampaignDetailPayload
}

const ITEMS_PER_PAGE = 15

const STATUS_BADGE_MAP: Record<CampaignStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: 'ACTIVE',
    className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  },
  PAUSED: {
    label: 'PAUSED',
    className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
  },
  COMPLETED: {
    label: 'COMPLETED',
    className: 'bg-muted text-muted-foreground border-border',
  },
}

const CATEGORY_BADGE_MAP: Record<CampaignExpenseCategory, string> = {
  TRAVEL: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25',
  ACCOMMODATION: 'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/25',
  FOOD: 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25',
  OTHER: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25',
}

const PAYMENT_BADGE_MAP: Record<string, string> = {
  ONLINE: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/25',
  CASH: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25',
  UPI: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-300 border-cyan-500/25',
  CARD: 'bg-purple-500/12 text-purple-600 dark:text-purple-300 border-purple-500/25',
  BANK_TRANSFER: 'bg-blue-500/12 text-blue-600 dark:text-blue-300 border-blue-500/25',
}

const CATEGORY_CARDS: Array<{
  key: CampaignExpenseCategory
  title: string
  icon: typeof Plane
  iconClass: string
  bgClass: string
  barClass: string
}> = [
  {
    key: 'TRAVEL',
    title: 'TRAVEL',
    icon: Plane,
    iconClass: 'text-primary',
    bgClass: 'bg-muted/60 border-border',
    barClass: 'bg-sky-500/70',
  },
  {
    key: 'ACCOMMODATION',
    title: 'ACCOMMODATION',
    icon: Building2,
    iconClass: 'text-primary',
    bgClass: 'bg-muted/60 border-border',
    barClass: 'bg-violet-500/70',
  },
  {
    key: 'FOOD',
    title: 'FOOD',
    icon: UtensilsCrossed,
    iconClass: 'text-primary',
    bgClass: 'bg-muted/60 border-border',
    barClass: 'bg-amber-500/70',
  },
  {
    key: 'OTHER',
    title: 'OTHER EXPENSE',
    icon: Package,
    iconClass: 'text-primary',
    bgClass: 'bg-muted/60 border-border',
    barClass: 'bg-emerald-500/70',
  },
]

function formatReadableDate(dateStr: string): string {
  try {
    const parsed = parseISO(dateStr)
    if (isNaN(parsed.getTime())) return dateStr
    return format(parsed, 'MMM dd, yyyy')
  } catch {
    return dateStr
  }
}

function formatCompactK(val: number): string {
  if (val >= 1000) {
    const k = val / 1000
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`
  }
  return `₹${val.toLocaleString('en-IN')}`
}

export function CampaignDetailClient({ initialData }: CampaignDetailClientProps) {
  const router = useRouter()
  const [data, setData] = useState<CampaignDetailPayload>(initialData)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CampaignExpenseCategory>('ALL')
  const [page, setPage] = useState(1)

  const [isEditCampaignOpen, setIsEditCampaignOpen] = useState(false)
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<AccountingCampaignExpense | null>(null)
  const [overviewCategory, setOverviewCategory] = useState<CampaignExpenseCategory | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AccountingCampaignExpense | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const { campaign, expenses, clients } = data

  const refreshDetail = async () => {
    const res = await getCampaignDetailAction(campaign.id)
    if (res.success && res.data) {
      setData(res.data)
    }
  }

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase()
    return expenses.filter((exp) => {
      if (categoryFilter !== 'ALL' && exp.category !== categoryFilter) return false
      if (!q) return true
      return (
        exp.description.toLowerCase().includes(q) ||
        CAMPAIGN_CATEGORY_LABELS[exp.category].toLowerCase().includes(q) ||
        CAMPAIGN_PAYMENT_METHOD_LABELS[exp.payment_method].toLowerCase().includes(q)
      )
    })
  }, [expenses, search, categoryFilter])

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / ITEMS_PER_PAGE))
  const safePage = Math.min(page, totalPages)
  const paginatedExpenses = filteredExpenses.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  )

  const handleConfirmDeleteExpense = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      const res = await deleteCampaignExpenseAction(deleteTarget.id, campaign.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete expense')
        return
      }
      toast.success('Expense deleted')
      setDeleteTarget(null)
      await refreshDetail()
    } finally {
      setIsDeleting(false)
    }
  }

  const statusMeta = STATUS_BADGE_MAP[campaign.status] || STATUS_BADGE_MAP.ACTIVE
  const isOverBudget = campaign.remaining < 0
  const spentBarWidth = Math.min(100, Math.max(0, campaign.spentPercent))

  return (
    <div className="space-y-6 max-w-full">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => router.push('/accounting/campaigns')}
            aria-label="Back to Campaigns"
            title="Back to Campaigns"
            className="w-9 h-9 rounded-xl bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
              {campaign.name}
            </h1>
            <Badge
              variant="outline"
              className={cn('text-[10px] font-bold tracking-wider px-2.5 py-0.5 shrink-0', statusMeta.className)}
            >
              {statusMeta.label}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setIsEditCampaignOpen(true)}
            >
              <Pencil className="h-4 w-4" />
              Edit Campaign
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={() => {
                setEditingExpense(null)
                setIsExpenseModalOpen(true)
              }}
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
        </div>
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-4">
        <div className="bg-card border border-border rounded-xl p-3.5 md:p-5 space-y-1.5 md:space-y-2 shadow-xs min-w-0">
          <p className="text-[10px] md:text-[11px] font-bold tracking-wider text-muted-foreground uppercase truncate">
            Total Budget
          </p>
          <p className="text-xl md:text-3xl font-bold font-mono text-foreground tabular-nums">
            ₹{campaign.total_budget.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-card border border-border rounded-xl p-3.5 md:p-5 space-y-2 md:space-y-2.5 shadow-xs min-w-0">
          <p className="text-[10px] md:text-[11px] font-bold tracking-wider text-muted-foreground uppercase truncate">
            Total Spent
          </p>
          <p className="text-xl md:text-3xl font-bold font-mono text-rose-600 dark:text-rose-400 tabular-nums">
            ₹{campaign.spent.toLocaleString('en-IN')}
          </p>
          <div className="h-1.5 md:h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                isOverBudget ? 'bg-rose-500' : 'bg-primary'
              )}
              style={{ width: `${spentBarWidth}%` }}
            />
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 flex items-center justify-between md:block bg-card border border-border rounded-xl p-3.5 md:p-5 md:space-y-2 shadow-xs min-w-0">
          <p className="text-[10px] md:text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
            Remaining Budget
          </p>
          <p
            className={cn(
              'text-xl md:text-3xl font-bold font-mono tabular-nums',
              isOverBudget
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            )}
          >
            {isOverBudget ? '-' : ''}₹{Math.abs(campaign.remaining).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Budget Breakdown (4 Clickable Category Cards) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-foreground">Budget Breakdown</h2>
          <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Tap card for details
          </span>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {CATEGORY_CARDS.map((card) => {
            const b = campaign.breakdown[card.key]
            const Icon = card.icon
            const hasAllocation = b.allocated > 0
            const isOverAlloc = hasAllocation && b.spent > b.allocated
            const allocWidth = hasAllocation
              ? Math.min(100, Math.round((b.spent / b.allocated) * 100))
              : 0

            return (
              <div
                key={card.key}
                role="button"
                tabIndex={0}
                onClick={() => setOverviewCategory(card.key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setOverviewCategory(card.key)
                  }
                }}
                className="bg-card border border-border rounded-xl p-3 sm:p-4 hover:border-border/80 transition-all cursor-pointer space-y-2.5 sm:space-y-3 shadow-xs min-w-0"
              >
                <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                  <div
                    className={cn(
                      'flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl border',
                      card.bgClass
                    )}
                  >
                    <Icon className={cn('h-4 w-4 sm:h-5 sm:w-5', card.iconClass)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-bold tracking-wider text-muted-foreground uppercase truncate">
                      {card.title}
                    </p>
                    <p className="text-base sm:text-xl font-bold font-mono text-foreground tabular-nums truncate">
                      ₹{b.spent.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-muted-foreground truncate">
                      {b.percentOfTotalSpent}% of total
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-border/50 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold tracking-wider text-muted-foreground uppercase">
                      Allocation
                    </span>
                    <span
                      className={cn(
                        'font-mono font-semibold',
                        !hasAllocation
                          ? 'text-muted-foreground'
                          : isOverAlloc
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {hasAllocation ? formatCompactK(b.allocated) : 'No limit set'}
                    </span>
                  </div>
                  {hasAllocation && (
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          isOverAlloc ? 'bg-rose-500/75' : card.barClass
                        )}
                        style={{ width: `${allocWidth}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Expense History Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base sm:text-lg font-bold text-foreground">Expense History</h2>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Search expenses..."
                className="pl-9 h-10"
              />
            </div>
            <div className="w-44">
              <Dropdown
                searchable={false}
                value={categoryFilter}
                onChange={(val) => {
                  setCategoryFilter(val as 'ALL' | CampaignExpenseCategory)
                  setPage(1)
                }}
                options={[
                  { value: 'ALL', label: 'All Categories' },
                  { value: 'TRAVEL', label: 'Travel' },
                  { value: 'ACCOMMODATION', label: 'Accommodation' },
                  { value: 'FOOD', label: 'Food' },
                  { value: 'OTHER', label: 'Other Expense' },
                ]}
                className="space-y-0"
                buttonClassName="h-10"
              />
            </div>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block rounded-xl border border-border bg-card overflow-hidden shadow-xs">
          <Table>
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground pl-5">
                  Date
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Type
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Description
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Payment
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                  Amount
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-5">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedExpenses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    No campaign expenses recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                paginatedExpenses.map((exp) => (
                  <TableRow key={exp.id} className="border-border hover:bg-muted/30 transition-colors">
                    <TableCell className="text-xs text-muted-foreground pl-5 whitespace-nowrap">
                      {formatReadableDate(exp.expense_date)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-semibold uppercase',
                          CATEGORY_BADGE_MAP[exp.category] || 'bg-muted text-muted-foreground border-border'
                        )}
                      >
                        {CAMPAIGN_CATEGORY_LABELS[exp.category]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm font-medium text-foreground">
                      {exp.description}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-semibold uppercase',
                          PAYMENT_BADGE_MAP[exp.payment_method] || 'bg-primary/10 text-primary border-primary/20'
                        )}
                      >
                        {CAMPAIGN_PAYMENT_METHOD_LABELS[exp.payment_method] || exp.payment_method}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-foreground whitespace-nowrap">
                      ₹{Number(exp.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right pr-5">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Edit expense"
                          onClick={() => {
                            setEditingExpense(exp)
                            setIsExpenseModalOpen(true)
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Delete expense"
                          className="hover:text-destructive"
                          onClick={() => setDeleteTarget(exp)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-2.5">
          {paginatedExpenses.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
              No campaign expenses recorded yet.
            </div>
          ) : (
            paginatedExpenses.map((exp) => (
              <div
                key={exp.id}
                className="rounded-xl border border-border bg-card p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground">{exp.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatReadableDate(exp.expense_date)}
                    </p>
                  </div>
                  <p className="text-sm font-bold font-mono text-foreground shrink-0">
                    ₹{Number(exp.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border/50">
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-semibold uppercase',
                        CATEGORY_BADGE_MAP[exp.category] || 'bg-muted text-muted-foreground border-border'
                      )}
                    >
                      {CAMPAIGN_CATEGORY_LABELS[exp.category]}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-semibold uppercase',
                        PAYMENT_BADGE_MAP[exp.payment_method] || 'bg-primary/10 text-primary border-primary/20'
                      )}
                    >
                      {CAMPAIGN_PAYMENT_METHOD_LABELS[exp.payment_method] || exp.payment_method}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => {
                        setEditingExpense(exp)
                        setIsExpenseModalOpen(true)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="hover:text-destructive"
                      onClick={() => setDeleteTarget(exp)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <Pagination
          total={filteredExpenses.length}
          page={safePage}
          pageSize={ITEMS_PER_PAGE}
          onPageChange={setPage}
          itemLabel="expenses"
        />
      </div>

      {/* Modals */}
      <CampaignModal
        open={isEditCampaignOpen}
        onOpenChange={setIsEditCampaignOpen}
        clients={clients}
        campaignToEdit={campaign}
        onSuccess={refreshDetail}
        onDeleted={() => router.push('/accounting/campaigns')}
      />

      <CampaignExpenseModal
        open={isExpenseModalOpen}
        onOpenChange={setIsExpenseModalOpen}
        campaignId={campaign.id}
        expenseToEdit={editingExpense}
        defaultCategory={overviewCategory || 'TRAVEL'}
        onSuccess={refreshDetail}
      />

      <CategoryOverviewModal
        open={Boolean(overviewCategory)}
        onOpenChange={(open) => {
          if (!open) setOverviewCategory(null)
        }}
        category={overviewCategory}
        breakdown={overviewCategory ? campaign.breakdown[overviewCategory] : null}
        expenses={expenses}
        onEditExpense={(exp) => {
          setEditingExpense(exp)
          setIsExpenseModalOpen(true)
        }}
        onDeleteExpense={(exp) => setDeleteTarget(exp)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title="Delete Campaign Expense"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.description}" (₹${Number(
                deleteTarget.amount
              ).toLocaleString('en-IN')})?`
            : ''
        }
        confirmText="Delete"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={handleConfirmDeleteExpense}
      />
    </div>
  )
}
