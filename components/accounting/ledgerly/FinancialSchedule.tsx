'use client'

import { useState } from 'react'
import { ArrowUpRight, ArrowDownLeft, CheckCircle2, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { toast } from 'sonner'
import {
  markScheduleItemDoneAction,
  type LedgerlyScheduleItem,
} from '@/lib/actions/ledgerly-accounting'

interface FinancialScheduleProps {
  receivables: LedgerlyScheduleItem[]
  payables: LedgerlyScheduleItem[]
  onUpdated?: () => void
}

export function FinancialSchedule({ receivables, payables, onUpdated }: FinancialScheduleProps) {
  const [activeTab, setActiveTab] = useState<'receivables' | 'payables'>('receivables')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmItem, setConfirmItem] = useState<LedgerlyScheduleItem | null>(null)

  const isReceiving = activeTab === 'receivables'
  const activeList = isReceiving ? receivables : payables

  const handleCheck = async () => {
    if (!confirmItem) return
    const item = confirmItem

    setBusyId(item.id)
    try {
      const res = await markScheduleItemDoneAction({
        id: item.id,
        type: item.type,
        source: item.source,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to update status')
      } else {
        toast.success(item.type === 'receivable' ? 'Marked as received' : 'Marked as paid')
        setConfirmItem(null)
        onUpdated?.()
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Card className="flex flex-col h-full w-full bg-card border border-border rounded-xl overflow-hidden shadow-xs py-0 gap-0">
      <CardHeader className="px-5 py-3 border-b border-border space-y-2.5">
        <CardTitle className="text-base font-semibold text-foreground">Financial Schedule</CardTitle>

        <div className="grid grid-cols-2 gap-1 p-1 bg-muted/50 rounded-lg border border-border">
          <Button
            type="button"
            size="sm"
            variant={isReceiving ? 'default' : 'ghost'}
            onClick={() => setActiveTab('receivables')}
            className="w-full"
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Receivables
            {receivables.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-black/20">
                {receivables.length}
              </span>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant={!isReceiving ? 'default' : 'ghost'}
            onClick={() => setActiveTab('payables')}
            className="w-full"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Payables
            {payables.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-black/20">
                {payables.length}
              </span>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[350px]">
        {activeList.length === 0 ? (
          <div className="text-muted-foreground text-xs text-center py-8">
            No upcoming {activeTab} found.
          </div>
        ) : (
          activeList.map((item) => (
            <div
              key={`${item.source}-${item.id}`}
              className="group flex items-center justify-between p-3 rounded-lg bg-muted/20 border border-border hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => setConfirmItem(item)}
                  className="text-muted-foreground hover:text-primary transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
                  title={isReceiving ? 'Mark as Received' : 'Mark as Paid'}
                >
                  {busyId === item.id ? (
                    <CheckCircle2 size={18} className="text-primary animate-pulse" />
                  ) : (
                    <Circle size={18} />
                  )}
                </button>

                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{item.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {item.subtitle} • Due {item.due}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0 ml-3">
                <p
                  className={cn(
                    'text-sm font-semibold font-mono mb-1',
                    isReceiving ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
                  )}
                >
                  {isReceiving ? '+' : '-'}₹{item.amount.toLocaleString('en-IN')}
                </p>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] uppercase tracking-wider font-semibold',
                    item.status === 'OVERDUE'
                      ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                      : item.status === 'AUTOPAY'
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20'
                        : item.status === 'PENDING' || item.status === 'DELAYED'
                          ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                          : 'text-muted-foreground border-border'
                  )}
                >
                  {item.status}
                </Badge>
              </div>
            </div>
          ))
        )}
      </CardContent>

      <ConfirmModal
        open={!!confirmItem}
        onOpenChange={(open) => !open && setConfirmItem(null)}
        title={confirmItem?.type === 'receivable' ? 'Mark as Received' : 'Mark as Paid'}
        description={
          confirmItem
            ? `Confirm marking "${confirmItem.title}" (₹${confirmItem.amount.toLocaleString('en-IN')}) as ${
                confirmItem.type === 'receivable' ? 'received' : 'paid'
              }?`
            : ''
        }
        confirmText={confirmItem?.type === 'receivable' ? 'Mark Received' : 'Mark Paid'}
        variant="default"
        onConfirm={handleCheck}
        isLoading={!!busyId}
      />
    </Card>
  )
}
