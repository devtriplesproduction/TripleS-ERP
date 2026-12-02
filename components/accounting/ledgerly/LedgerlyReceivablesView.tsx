'use client'

import { useState } from 'react'
import { format, differenceInDays } from 'date-fns'
import { toast } from 'sonner'
import { AlertCircle, PauseCircle, CheckCircle, Calendar, Receipt } from 'lucide-react'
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
import { getReceivables, extendReceivableDateAction } from '@/lib/actions/accounting'
import {
  resolveLedgerlyReceivableAction,
  putLedgerlyReceivableOnHoldAction,
} from '@/lib/actions/ledgerly-accounting'
import type { ReceivableRecord } from '@/types/accounting'

interface LedgerlyReceivablesViewProps {
  initialReceivables: ReceivableRecord[]
}

export function LedgerlyReceivablesView({ initialReceivables }: LedgerlyReceivablesViewProps) {
  const [activeTab, setActiveTab] = useState('overdue')
  const [items, setItems] = useState<ReceivableRecord[]>(initialReceivables)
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
    const res = await getReceivables()
    if (res.success && res.data) {
      setItems(res.data)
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
    <div className="space-y-6">
      <PageHeader
        title="Receivables"
        subtitle="Track overdue payments, manage grace periods, and resolve holds."
        icon={Receipt}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-fit">
          <TabsTrigger value="overdue">
            <AlertCircle size={14} className="mr-1.5" />
            Overdue ({overdueItems.length})
          </TabsTrigger>
          <TabsTrigger value="hold">
            <PauseCircle size={14} className="mr-1.5" />
            On Hold ({onHoldItems.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overdue">
          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                    Client
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Project / Plan
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Expected Date
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Overdue
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Amount
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-6">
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
          <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pl-6">
                    Client
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Project / Plan
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Hold Notes
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Amount
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-6">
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
      </Tabs>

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
    </div>
  )
}
