'use client'

import { useState, useMemo } from 'react'
import {
  JournalEntry,
  LedgerAccount,
} from '@/types/accounting'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { JournalEntryModal } from './JournalEntryModal'
import {
  postJournalEntryAction,
  deleteJournalEntryAction,
  reverseJournalEntryAction,
} from '@/lib/actions/accounting'
import { cn, formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  RotateCcw,
  Trash2,
  Edit2,
  Eye,
  Layers,
  ArrowRightLeft,
  AlertCircle,
  Loader2,
} from 'lucide-react'

interface JournalEntryListProps {
  initialEntries: JournalEntry[]
  ledgerAccounts: LedgerAccount[]
}

export function JournalEntryList({
  initialEntries,
  ledgerAccounts,
}: JournalEntryListProps) {
  const [entries, setEntries] = useState<JournalEntry[]>(initialEntries)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [entryToEdit, setEntryToEdit] = useState<JournalEntry | null>(null)

  // View Details Modal
  const [viewingEntry, setViewingEntry] = useState<JournalEntry | null>(null)

  // Reverse Dialog
  const [isReverseModalOpen, setIsReverseModalOpen] = useState(false)
  const [entryToReverse, setEntryToReverse] = useState<JournalEntry | null>(null)
  const [reversalReason, setReversalReason] = useState('')
  const [isReversing, setIsReversing] = useState(false)

  // Action Loading states
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)

  // Metrics
  const metrics = useMemo(() => {
    let totalPosted = 0
    let totalDraft = 0
    let totalValue = 0

    for (const e of entries) {
      if (e.status === 'Posted') {
        totalPosted++
        totalValue += e.total_debit || 0
      } else {
        totalDraft++
      }
    }

    return {
      totalCount: entries.length,
      totalPosted,
      totalDraft,
      totalValue: Math.round(totalValue * 100) / 100,
    }
  }, [entries])

  // Filtered list
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (selectedStatus !== 'ALL' && e.status !== selectedStatus) return false
      if (startDate && e.entry_date < startDate) return false
      if (endDate && e.entry_date > endDate) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchesNum = e.entry_number.toLowerCase().includes(q)
        const matchesRef = (e.reference_number || '').toLowerCase().includes(q)
        const matchesDesc = e.description.toLowerCase().includes(q)
        const matchesLine = e.lines.some((l) =>
          l.account_name.toLowerCase().includes(q) ||
          (l.account_code && l.account_code.toLowerCase().includes(q))
        )
        if (!matchesNum && !matchesRef && !matchesDesc && !matchesLine) return false
      }
      return true
    })
  }, [entries, selectedStatus, startDate, endDate, searchQuery])

  const handlePost = async (entry: JournalEntry) => {
    setActionLoadingId(entry.id)
    try {
      const res = await postJournalEntryAction(entry.id)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to post journal entry')
        return
      }

      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? res.data! : e))
      )
      toast.success(`Journal entry ${entry.entry_number} posted to General Ledger`)
    } catch (err: any) {
      toast.error(err.message || 'Error posting journal entry')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleDeleteDraft = async (entry: JournalEntry) => {
    if (!confirm(`Are you sure you want to delete draft entry ${entry.entry_number}?`)) {
      return
    }

    setActionLoadingId(entry.id)
    try {
      const res = await deleteJournalEntryAction(entry.id)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete draft entry')
        return
      }

      setEntries((prev) => prev.filter((e) => e.id !== entry.id))
      toast.success(`Draft entry ${entry.entry_number} deleted`)
    } catch (err: any) {
      toast.error(err.message || 'Error deleting journal entry')
    } finally {
      setActionLoadingId(null)
    }
  }

  const handleConfirmReverse = async () => {
    if (!entryToReverse) return
    setIsReversing(true)
    try {
      const res = await reverseJournalEntryAction(entryToReverse.id, reversalReason)
      if (!res.success || !res.data) {
        toast.error(res.error || 'Failed to reverse journal entry')
        return
      }

      // Update original entry with reversed_by link, and add reversal entry to top
      setEntries((prev) => [
        res.data!,
        ...prev.map((e) =>
          e.id === entryToReverse.id
            ? { ...e, reversed_by_entry_id: res.data!.id }
            : e
        ),
      ])

      toast.success(
        `Entry ${entryToReverse.entry_number} reversed by new voucher ${res.data.entry_number}`
      )
      setIsReverseModalOpen(false)
      setEntryToReverse(null)
      setReversalReason('')
    } catch (err: any) {
      toast.error(err.message || 'Error reversing journal entry')
    } finally {
      setIsReversing(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Journal Entries"
        subtitle="Record balanced debit and credit entries"
        actions={
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setEntryToEdit(null)
                setIsModalOpen(true)
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="w-4 h-4 mr-2" />
              New Journal Entry
            </Button>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Total Vouchers</span>
              <FileText className="w-4 h-4 text-primary" />
            </div>
            <div className="text-xl font-bold mt-1 text-foreground">
              {metrics.totalCount}
            </div>
            <span className="text-[11px] text-muted-foreground">Recorded in system</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Posted Entries</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-emerald-500">
              {metrics.totalPosted}
            </div>
            <span className="text-[11px] text-muted-foreground">Committed to Ledger</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Draft Entries</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-amber-500">
              {metrics.totalDraft}
            </div>
            <span className="text-[11px] text-muted-foreground">Pending review / post</span>
          </CardContent>
        </Card>

        <Card className="bg-card border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Posted Turnover</span>
              <ArrowRightLeft className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-xl font-bold mt-1 text-blue-500">
              {formatCurrency(metrics.totalValue)}
            </div>
            <span className="text-[11px] text-muted-foreground">Total debits posted</span>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by entry #, reference, narration, account..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>

        <div className="flex items-center gap-2">
          <Select value={selectedStatus} onValueChange={(val) => setSelectedStatus(val || 'ALL')}>
            <SelectTrigger className="w-[130px] bg-card border-border">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Status</SelectItem>
              <SelectItem value="Posted">Posted</SelectItem>
              <SelectItem value="Draft">Draft</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-[135px] h-9 text-xs bg-card border-border"
              title="Filter from date"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-[135px] h-9 text-xs bg-card border-border"
              title="Filter to date"
            />
          </div>

          {(startDate || endDate || searchQuery) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStartDate('')
                setEndDate('')
                setSearchQuery('')
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Journal Entries Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-[110px] font-semibold">Date</TableHead>
              <TableHead className="w-[130px] font-semibold">Entry #</TableHead>
              <TableHead className="w-[130px] font-semibold">Reference</TableHead>
              <TableHead className="font-semibold">Narration & Accounts</TableHead>
              <TableHead className="w-[140px] text-right font-semibold">Amount (₹)</TableHead>
              <TableHead className="w-[120px] text-center font-semibold">Status</TableHead>
              <TableHead className="w-[140px] text-right font-semibold">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredEntries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Layers className="w-8 h-8 text-muted-foreground/50" />
                    <p>No journal entries found matching your criteria.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredEntries.map((entry) => (
                <TableRow key={entry.id} className="border-border hover:bg-muted/40 transition-colors">
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {entry.entry_date}
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {entry.entry_number}
                    </span>
                    {entry.reversal_of_entry_id && (
                      <div className="text-[10px] text-purple-400 font-mono">Reversal Entry</div>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {entry.reference_number || '—'}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-sm text-foreground">{entry.description}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {entry.lines.slice(0, 3).map((line, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center text-[10px] bg-secondary/80 text-secondary-foreground rounded px-1.5 py-0.5"
                        >
                          <span className="font-mono text-primary font-medium mr-1">
                            {line.account_code || 'Acc'}
                          </span>
                          {line.account_name}
                          <span className="text-muted-foreground ml-1">
                            ({line.debit > 0 ? `Dr ₹${line.debit}` : `Cr ₹${line.credit}`})
                          </span>
                        </span>
                      ))}
                      {entry.lines.length > 3 && (
                        <span className="text-[10px] text-muted-foreground">
                          +{entry.lines.length - 3} more
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm font-semibold">
                    {formatCurrency(entry.total_debit)}
                  </TableCell>
                  <TableCell className="text-center">
                    {entry.reversed_by_entry_id ? (
                      <Badge variant="outline" className="text-[11px] bg-purple-500/10 text-purple-400 border-purple-500/30">
                        Reversed
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[11px]',
                          entry.status === 'Posted'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                        )}
                      >
                        {entry.status}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* View Details */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-primary hover:bg-primary/10"
                        title="View Details"
                        onClick={() => setViewingEntry(entry)}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>

                      {entry.status === 'Draft' ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:text-foreground hover:bg-muted"
                            title="Edit Draft"
                            onClick={() => {
                              setEntryToEdit(entry)
                              setIsModalOpen(true)
                            }}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:text-emerald-500 hover:bg-emerald-500/10"
                            title="Post to Ledger"
                            disabled={actionLoadingId === entry.id}
                            onClick={() => handlePost(entry)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:text-destructive hover:bg-destructive/10"
                            title="Delete Draft"
                            disabled={actionLoadingId === entry.id}
                            onClick={() => handleDeleteDraft(entry)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      ) : (
                        /* Posted Entry Actions */
                        !entry.reversed_by_entry_id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:text-purple-400 hover:bg-purple-500/10"
                            title="Reverse Journal Entry"
                            onClick={() => {
                              setEntryToReverse(entry)
                              setIsReverseModalOpen(true)
                            }}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </Button>
                        )
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* View Voucher Details Dialog */}
      {viewingEntry && (
        <Dialog open={!!viewingEntry} onOpenChange={() => setViewingEntry(null)}>
          <DialogContent className="max-w-2xl bg-card text-card-foreground border-border">
            <DialogHeader>
              <div className="flex items-center justify-between">
                <DialogTitle className="text-lg font-bold font-mono">
                  {viewingEntry.entry_number}
                </DialogTitle>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-xs',
                    viewingEntry.status === 'Posted'
                      ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                  )}
                >
                  {viewingEntry.status}
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <span className="text-xs text-muted-foreground block">Date</span>
                  <span className="font-medium">{viewingEntry.entry_date}</span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Reference</span>
                  <span className="font-medium font-mono">
                    {viewingEntry.reference_number || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Project / Tag</span>
                  <span className="font-medium">{viewingEntry.campaign_project || '—'}</span>
                </div>
              </div>

              <div>
                <span className="text-xs text-muted-foreground block">Narration</span>
                <p className="text-sm mt-0.5 bg-muted/40 p-2.5 rounded border border-border">
                  {viewingEntry.description}
                </p>
              </div>

              {/* Lines Breakdown */}
              <div className="border border-border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border">
                      <TableHead className="font-semibold text-xs">Account</TableHead>
                      <TableHead className="font-semibold text-xs">Description</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Debit (₹)</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Credit (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {viewingEntry.lines.map((l, idx) => (
                      <TableRow key={idx} className="border-border text-xs">
                        <TableCell>
                          <span className="font-mono text-primary font-medium mr-1.5">
                            {l.account_code || ''}
                          </span>
                          {l.account_name}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {l.description || '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono font-medium">
                          {l.debit > 0 ? formatCurrency(l.debit) : '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono font-medium">
                          {l.credit > 0 ? formatCurrency(l.credit) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="border-border font-bold bg-muted/30">
                      <TableCell colSpan={2} className="text-right">
                        Total
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatCurrency(viewingEntry.total_debit)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatCurrency(viewingEntry.total_credit)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setViewingEntry(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Reverse Journal Entry Modal */}
      {entryToReverse && (
        <Dialog open={isReverseModalOpen} onOpenChange={setIsReverseModalOpen}>
          <DialogContent className="max-w-md bg-card text-card-foreground border-border">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-purple-400" />
                Reverse Journal Entry {entryToReverse.entry_number}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-3 py-2 text-sm">
              <p className="text-muted-foreground">
                In accordance with proper accounting audit standards, posted journal entries are never deleted.
                Reversing this voucher will post an equal and opposite entry that reverses debits and credits
                across all affected ledger accounts.
              </p>

              <div className="space-y-1.5">
                <Label htmlFor="revReason">Reversal Reason / Audit Note</Label>
                <Textarea
                  id="revReason"
                  placeholder="e.g. Correcting error in invoice classification / duplicate billing..."
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  rows={2}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setIsReverseModalOpen(false)
                  setEntryToReverse(null)
                }}
                disabled={isReversing}
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmReverse}
                disabled={isReversing}
                className="bg-purple-600 hover:bg-purple-700 text-white"
              >
                {isReversing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Confirm Reversal
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Add / Edit Modal */}
      <JournalEntryModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setEntryToEdit(null)
        }}
        entryToEdit={entryToEdit}
        ledgerAccounts={ledgerAccounts}
        onSuccess={(updatedEntry) => {
          setEntries((prev) => {
            const exists = prev.some((e) => e.id === updatedEntry.id)
            if (exists) {
              return prev.map((e) => (e.id === updatedEntry.id ? updatedEntry : e))
            }
            return [updatedEntry, ...prev]
          })
        }}
      />
    </div>
  )
}
