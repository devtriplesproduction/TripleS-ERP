'use client'

import { useState } from 'react'
import { ArrowUpRight, ArrowDownLeft, CheckCircle2, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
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
    <div className="flex flex-col h-full w-full bg-card border border-border rounded-3xl overflow-hidden shadow-sm dark:shadow-2xl">
      <div className="p-6 pb-4 border-b border-border flex flex-col gap-4">
        <div className="flex justify-between items-center">
          <h2 className="text-[18px] font-semibold text-foreground">Financial Schedule</h2>
        </div>

        <div className="grid grid-cols-2 p-1 bg-muted rounded-xl border border-border">
          <button
            type="button"
            onClick={() => setActiveTab('receivables')}
            className={cn(
              'py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-2',
              isReceiving ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <ArrowDownLeft size={14} />
            Receivables
            {receivables.length > 0 && (
              <span className={cn(
                'ml-1 px-1.5 py-0.5 text-[10px] rounded-full',
                isReceiving ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-background text-foreground'
              )}>
                {receivables.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('payables')}
            className={cn(
              'py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-2',
              !isReceiving ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <ArrowUpRight size={14} />
            Payables
            {payables.length > 0 && (
              <span className={cn(
                'ml-1 px-1.5 py-0.5 text-[10px] rounded-full',
                !isReceiving ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-background text-foreground'
              )}>
                {payables.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[350px]">
        {activeList.length === 0 ? (
          <div className="text-muted-foreground text-xs text-center py-8">
            No upcoming {activeTab} found.
          </div>
        ) : (
          activeList.map((item) => (
            <div
              key={`${item.source}-${item.id}`}
              className="group flex items-center justify-between p-3.5 rounded-2xl bg-muted/40 border border-border hover:bg-muted/80 transition-all"
            >
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => setConfirmItem(item)}
                  className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                  title={isReceiving ? 'Mark as Received' : 'Mark as Paid'}
                >
                  {busyId === item.id ? (
                    <CheckCircle2 size={18} className="text-foreground animate-pulse" />
                  ) : (
                    <Circle size={18} />
                  )}
                </button>

                <div>
                  <p className="text-[13px] font-medium text-foreground transition-colors">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-2">
                    <span>{item.subtitle}</span>
                    <span>•</span>
                    <span>Due {item.due}</span>
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p
                  className={cn(
                    'text-[13px] font-bold mb-1',
                    isReceiving ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
                  )}
                >
                  {isReceiving ? '+' : '-'}₹{item.amount.toLocaleString('en-IN')}
                </p>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[9px] h-4 px-1.5 border-0 uppercase tracking-wider font-bold',
                    item.status === 'OVERDUE'
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                      : item.status === 'PENDING' || item.status === 'DELAYED'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-muted text-muted-foreground'
                  )}
                >
                  {item.status}
                </Badge>
              </div>
            </div>
          ))
        )}
      </div>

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
    </div>
  )
}
