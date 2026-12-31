'use client'

import { useState } from 'react'
import { format, differenceInDays } from 'date-fns'
import { toast } from 'sonner'
import { AlertCircle, PauseCircle, CheckCircle, Calendar, Receipt, Clock } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import {
  getReceivables,
  getIncomeRecords,
  updateIncomeAction,
  extendReceivableDateAction,
} from '@/lib/actions/accounting'
import {
  resolveLedgerlyReceivableAction,
  putLedgerlyReceivableOnHoldAction,
} from '@/lib/actions/ledgerly-accounting'
import type { ReceivableRecord, IncomeRecord } from '@/types/accounting'

interface LedgerlyReceivablesViewProps {
  initialReceivables: ReceivableRecord[]
  initialPendingIncome?: IncomeRecord[]
}

export function LedgerlyReceivablesView({
  initialReceivables,
  initialPendingIncome = [],
}: LedgerlyReceivablesViewProps) {
  const [activeTab, setActiveTab] = useState(
    initialPendingIncome.length > 0 ? 'pending' : 'overdue'
  )
  const [items, setItems] = useState<ReceivableRecord[]>(initialReceivables)
  const [pendingIncome, setPendingIncome] = useState<IncomeRecord[]>(initialPendingIncome)
  const [confirmPendingIncome, setConfirmPendingIncome] = useState<IncomeRecord | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [confirmReceivedItem, setConfirmReceivedItem] = useState<ReceivableRecord | null>(null)
  const [snoozeItem, setSnoozeItem] = useState<ReceivableRecord | null>(null)
  const [holdItem, setHoldItem] = useState<ReceivableRecord | null>(null)
  const [resolveItem, setResolveItem] = useState<ReceivableRecord | null>(null)

  const [snoozeDate, setSnoozeDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'))
  const [holdForm, setHoldForm] = useState({ reason: '', note: '', with: 'client' })
  const [resolveAction, setResolveAction] = useState<'received' | 'new_date'>('received')
  const [resolveDate, setResolveDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'))

  const refreshData = async () => {
    const [res, incRes] = await Promise.all([getReceivables(), getIncomeRecords()])
    if (res.success && res.data) {
      setItems(res.data)
    }
    if (incRes.success && incRes.data) {
      setPendingIncome(
        incRes.data.filter((item) => item.status === 'Pending' || item.cheque_status === 'Pending')
      )
    }
  }

  const handleMarkPendingIncomeReceived = async () => {
    if (!confirmPendingIncome) return
    setIsSubmitting(true)
    try {
      const res = await updateIncomeAction({
        id: confirmPendingIncome.id,
        status: 'Received',
        cheque_status: 'Cleared',
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to mark received')
        return
      }
      toast.success('Payment marked as received')
      setConfirmPendingIncome(null)
      await refreshData()
    } finally {
      setIsSubmitting(false)
    }
  }

  const overdueItems = items.filter((i) => i.status === 'Overdue')
  const onHoldItems = items.filter((i) => i.status === 'On Hold')

  const handleMarkReceived = async () => {
    if (!confirmReceivedItem) return
    setIsSubmitting(true)
    try {
      const res = await resolveLedgerlyReceivableAction({
        id: confirmReceivedItem.id,
        action: 'received',
        clientId: confirmReceivedItem.client_id,
        clientName: confirmReceivedItem.client_name,
        amount: Number(confirmReceivedItem.amount || 0),
        description: `${confirmReceivedItem.client_name}: ${confirmReceivedItem.project_plan}`,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to mark received')
        return
      }
      toast.success('Payment marked as received and recorded in Income')
      setConfirmReceivedItem(null)
      await refreshData()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSnooze = async () => {
    if (!snoozeItem || !snoozeDate) return
    setIsSubmitting(true)
    try {
      const res = await extendReceivableDateAction(snoozeItem.id, snoozeDate)
      if (!res.success) {
        toast.error(res.error || 'Failed to reschedule date')
        return
      }
      toast.success('Expected date updated')
      setSnoozeItem(null)
      await refreshData()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleHold = async () => {
    if (!holdItem || !holdForm.reason.trim()) {
      toast.error('Please enter a hold reason')
      return
    }
    setIsSubmitting(true)
    try {
      const res = await putLedgerlyReceivableOnHoldAction({
        id: holdItem.id,
        reason: holdForm.reason.trim(),
        note: holdForm.note.trim(),
        holdWith: holdForm.with,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to put on hold')
        return
      }
      toast.success('Receivable moved to On Hold')
      setHoldItem(null)
      setHoldForm({ reason: '', note: '', with: 'client' })
      await refreshData()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResolve = async () => {
    if (!resolveItem) return
    setIsSubmitting(true)
    try {
      const res = await resolveLedgerlyReceivableAction({
        id: resolveItem.id,
        action: resolveAction,
        newDate: resolveAction === 'new_date' ? resolveDate : undefined,
        clientId: resolveItem.client_id,
        clientName: resolveItem.client_name,
        amount: Number(resolveItem.amount || 0),
        description: `${resolveItem.client_name}: ${resolveItem.project_plan}`,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to resolve receivable')
        return
      }
      toast.success(
        resolveAction === 'received' ? 'Payment marked as received' : 'Receivable rescheduled'
      )
      setResolveItem(null)
      await refreshData()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
      <PageHeader
        title="Receivables & Dues"
        subtitle="Track overdue payments, manage grace periods, and resolve holds."
        icon={Receipt}
        actions={
          <TabsList className="w-fit max-w-full overflow-x-auto no-scrollbar">
            <TabsTrigger value="pending">
              <Clock size={14} className="mr-1.5" />
              Pending ({pendingIncome.length})
            </TabsTrigger>
            <TabsTrigger value="overdue">
              <AlertCircle size={14} className="mr-1.5" />
              Overdue ({overdueItems.length})
            </TabsTrigger>
            <TabsTrigger value="hold">
              <PauseCircle size={14} className="mr-1.5" />
              On Hold ({onHoldItems.length})
            </TabsTrigger>
          </TabsList>
        }
      />

      <TabsContent value="pending">
        {/* Mobile Pending Cards (< 768px) */}
        <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
          {pendingIncome.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No pending income entries found.
            </div>
          ) : (
            pendingIncome.map((entry) => (
              <div key={entry.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {entry.customer_name || 'Client'}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      {entry.description || entry.category || '—'}
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm font-bold text-foreground shrink-0">
                    ₹
                    {Number(entry.total_amount ?? entry.amount ?? 0).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] text-muted-foreground">{entry.income_date}</span>
                    <Badge
                      variant="outline"
                      className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px]"
                    >
                      {entry.payment_method || 'Pending'}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="h-7 text-[11px] border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 shrink-0"
                    onClick={() => setConfirmPendingIncome(entry)}
                  >
                    <CheckCircle size={12} className="mr-1" />
                    Mark Received
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
          <Table>
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground pl-6">
                  Client
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Description / Category
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Date
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">
                  Payment Via
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                  Amount
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-6">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pendingIncome.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    No pending income entries found.
                  </TableCell>
                </TableRow>
              ) : (
                pendingIncome.map((entry) => (
                  <TableRow key={entry.id} className="border-border hover:bg-muted/30">
                    <TableCell className="font-semibold text-foreground pl-6">
                      {entry.customer_name || 'Client'}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {entry.description || entry.category || '—'}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                      {entry.income_date}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px]"
                      >
                        {entry.payment_method || 'Pending'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-bold text-foreground font-mono whitespace-nowrap">
                      ₹{Number(entry.total_amount ?? entry.amount ?? 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell className="text-right pr-6">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="h-7 text-xs border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                        onClick={() => setConfirmPendingIncome(entry)}
                      >
                        <CheckCircle size={12} className="mr-1" />
                        Mark Received
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </TabsContent>

      <TabsContent value="overdue">
          {/* Mobile Overdue Cards (< 768px) */}
          <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
            {overdueItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No overdue receivables found.
              </div>
            ) : (
              overdueItems.map((item) => {
                const days =
                  item.overdue_days ||
                  Math.max(0, differenceInDays(new Date(), new Date(item.expected_date)))
                return (
                  <div key={item.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {item.client_name}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                          {item.project_plan} • Due {item.expected_date}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-foreground font-mono">
                          ₹{Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <Badge
                          variant="outline"
                          className="bg-rose-500/10 text-rose-500 border-rose-500/20 text-[10px]"
                        >
                          {days} days
                        </Badge>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-border/60">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          setSnoozeItem(item)
                          setSnoozeDate(item.expected_date || format(new Date(), 'yyyy-MM-dd'))
                        }}
                      >
                        <Calendar size={11} /> Snooze
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => setHoldItem(item)}
                      >
                        <PauseCircle size={11} /> Hold
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        className="h-7 text-[11px]"
                        onClick={() => setConfirmReceivedItem(item)}
                      >
                        <CheckCircle size={11} /> Received
                      </Button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
            <Table>
 <TableHeader>
                <TableRow className="border-border">
 <TableHead className="text-xs font-semibold text-muted-foreground pl-6">
                    Client
                  </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                    Project / Plan
                  </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                    Expected Date
                  </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                    Overdue
                  </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                    Amount
                  </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-6">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overdueItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                      No overdue receivables found.
                    </TableCell>
                  </TableRow>
                ) : (
                  overdueItems.map((item) => {
                    const days =
                      item.overdue_days ||
                      Math.max(0, differenceInDays(new Date(), new Date(item.expected_date)))
                    return (
                      <TableRow key={item.id} className="border-border hover:bg-muted/30">
                        <TableCell className="font-semibold text-foreground pl-6">
                          {item.client_name}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-xs">{item.project_plan}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">{item.expected_date}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-rose-500/10 text-rose-500 border-rose-500/20 text-[10px]">
                            {days} days
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-bold text-foreground font-mono">
                          ₹{Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right pr-6">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => {
                                setSnoozeItem(item)
                                setSnoozeDate(item.expected_date || format(new Date(), 'yyyy-MM-dd'))
                              }}
                            >
                              <Calendar size={12} /> Snooze
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => setHoldItem(item)}
                            >
                              <PauseCircle size={12} /> Hold
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              onClick={() => setConfirmReceivedItem(item)}
                            >
                              <CheckCircle size={12} /> Received
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="hold">
          {/* Mobile On Hold Cards (< 768px) */}
          <div className="md:hidden rounded-xl border border-border bg-card divide-y divide-border shadow-xs overflow-hidden">
            {onHoldItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No items currently on hold.
              </div>
            ) : (
              onHoldItems.map((item) => (
                <div key={item.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-foreground truncate">
                        {item.client_name}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                        {item.project_plan}
                      </div>
                    </div>
                    <div className="text-sm font-bold text-foreground font-mono shrink-0">
                      ₹{Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground truncate">
                      {item.notes || '—'}
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      className="h-7 text-[11px] shrink-0"
                      onClick={() => {
                        setResolveItem(item)
                        setResolveAction('received')
                        setResolveDate(format(new Date(), 'yyyy-MM-dd'))
                      }}
                    >
                      Resolve
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto shadow-xs">
            <Table>
 <TableHeader>
                <TableRow className="border-border">
 <TableHead className="text-xs font-semibold text-muted-foreground pl-6">
                    Client
                  </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                    Project / Plan
                  </TableHead>
 <TableHead className="text-xs font-semibold text-muted-foreground">
                    Hold Notes
                  </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                    Amount
                  </TableHead>
 <TableHead className="text-right text-xs font-semibold text-muted-foreground pr-6">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {onHoldItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No items currently on hold.
                    </TableCell>
                  </TableRow>
                ) : (
                  onHoldItems.map((item) => (
                    <TableRow key={item.id} className="border-border hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground pl-6">
                        {item.client_name}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">{item.project_plan}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{item.notes || '-'}</TableCell>
                      <TableCell className="text-right font-bold text-foreground font-mono">
                        ₹{Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-right pr-6">
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => {
                            setResolveItem(item)
                            setResolveAction('received')
                            setResolveDate(format(new Date(), 'yyyy-MM-dd'))
                          }}
                        >
                          Resolve
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

      <ConfirmModal
        open={!!confirmPendingIncome}
        onOpenChange={(open) => !open && setConfirmPendingIncome(null)}
        title="Mark Pending Income as Received"
        description={
          confirmPendingIncome
            ? `Confirm receipt of ₹${Number(
                confirmPendingIncome.total_amount ?? confirmPendingIncome.amount ?? 0
              ).toLocaleString('en-IN')} from ${
                confirmPendingIncome.customer_name || 'Client'
              }?`
            : ''
        }
        confirmText="Confirm Receipt"
        onConfirm={handleMarkPendingIncomeReceived}
        isLoading={isSubmitting}
      />

      <ConfirmModal
        open={!!confirmReceivedItem}
        onOpenChange={(open) => !open && setConfirmReceivedItem(null)}
        title="Mark Payment as Received"
        description={
          confirmReceivedItem
            ? `Mark ₹${Number(confirmReceivedItem.amount).toLocaleString('en-IN')} from ${confirmReceivedItem.client_name} as received? This will also record an Income entry for today.`
            : ''
        }
        confirmText="Mark Received"
        variant="default"
        onConfirm={handleMarkReceived}
        isLoading={isSubmitting}
      />

      <Dialog open={!!snoozeItem} onOpenChange={(open) => !open && setSnoozeItem(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Reschedule Expected Date</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">New Expected Date</Label>
              <DatePicker
                value={snoozeDate}
                onChange={(d) => d && setSnoozeDate(d)}
                className="h-10"
                contentClassName="z-[220]"
              />
            </div>
            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button type="button" variant="outline" onClick={() => setSnoozeItem(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSnooze} disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Update Date'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!holdItem} onOpenChange={(open) => !open && setHoldItem(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Put Receivable On Hold</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Reason</Label>
              <Input
                placeholder="e.g. Client requested delay"
                value={holdForm.reason}
                onChange={(e) => setHoldForm({ ...holdForm, reason: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Hold With</Label>
              <Select
                value={holdForm.with}
                onValueChange={(val) => val && setHoldForm({ ...holdForm, with: val })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>{holdForm.with === 'client' ? 'Client' : 'Internal'}</SelectValue>
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="client">Client</SelectItem>
                  <SelectItem value="internal">Internal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Notes</Label>
              <Textarea
                placeholder="Additional context..."
                value={holdForm.note}
                onChange={(e) => setHoldForm({ ...holdForm, note: e.target.value })}
              />
            </div>
            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button type="button" variant="outline" onClick={() => setHoldItem(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleHold} disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Confirm Hold'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resolveItem} onOpenChange={(open) => !open && setResolveItem(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Resolve Hold</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Resolution</Label>
              <Select
                value={resolveAction}
                onValueChange={(val) => val && setResolveAction(val as 'received' | 'new_date')}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {resolveAction === 'received' ? 'Mark as Received' : 'Reschedule Date'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="z-[200]">
                  <SelectItem value="received">Mark as Received</SelectItem>
                  <SelectItem value="new_date">Reschedule Date</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {resolveAction === 'new_date' && (
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">New Expected Date</Label>
                <DatePicker
                  value={resolveDate}
                  onChange={(d) => d && setResolveDate(d)}
                  className="h-10"
                  contentClassName="z-[220]"
                />
              </div>
            )}

            <DialogFooter className="!bg-transparent !mx-0 !mb-0 !px-0 !pb-0 !pt-4 !mt-2 border-t border-border sm:justify-center">
              <Button type="button" variant="outline" onClick={() => setResolveItem(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleResolve} disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'Confirm'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </Tabs>
  )
}
