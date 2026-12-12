'use client'

import { ArrowUpRight, ArrowDownLeft } from 'lucide-react'
import { format } from 'date-fns'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { LedgerlyRecentTx } from '@/lib/actions/ledgerly-accounting'

interface UpcomingSectionProps {
  transactions: LedgerlyRecentTx[]
}

export function UpcomingSection({ transactions }: UpcomingSectionProps) {
  return (
    <Card className="flex flex-col h-full w-full bg-card border border-border rounded-xl overflow-hidden shadow-xs py-0 gap-0">
      <CardHeader className="px-5 py-3 border-b border-border">
        <CardTitle className="text-base font-semibold text-foreground">Recent Transactions</CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-y-auto p-0 max-h-[350px]">
        {transactions.length === 0 ? (
          <div className="text-muted-foreground text-sm p-6 text-center">No recent transactions.</div>
        ) : (
          <div className="divide-y divide-border">
            {transactions.map((t, i) => (
              <TransactionItem key={`${t.id}-${i}`} transaction={t} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function TransactionItem({ transaction }: { transaction: LedgerlyRecentTx }) {
  const isInbound = transaction.direction === 'inbound'
  const dateObj = new Date(transaction.date)
  const dateLabel = isNaN(dateObj.getTime()) ? transaction.date : format(dateObj, 'MMM dd')

  return (
    <div className="flex items-center justify-between px-5 py-3.5 hover:bg-muted/30 transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-9 w-9 rounded-lg bg-muted/60 flex items-center justify-center border border-border shrink-0">
          {isInbound ? (
            <ArrowDownLeft className="text-emerald-500" size={16} />
          ) : (
            <ArrowUpRight className="text-rose-500" size={16} />
          )}
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground truncate">{transaction.name}</p>
          <p className="text-xs text-muted-foreground">
            {dateLabel} • {transaction.type}
          </p>
        </div>
      </div>

      <div className="text-right shrink-0 ml-3">
        <span
          className={cn(
            'text-sm font-semibold font-mono',
            isInbound ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
          )}
        >
          {isInbound ? '+' : '-'}₹{Number(transaction.amount || 0).toLocaleString('en-IN')}
        </span>
      </div>
    </div>
  )
}
