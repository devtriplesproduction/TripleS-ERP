'use client'

import { ArrowUpRight, ArrowDownLeft } from 'lucide-react'
import { format } from 'date-fns'
import type { LedgerlyRecentTx } from '@/lib/actions/ledgerly-accounting'

interface UpcomingSectionProps {
  transactions: LedgerlyRecentTx[]
}

export function UpcomingSection({ transactions }: UpcomingSectionProps) {
  return (
    <div className="flex flex-col h-full w-full">
      <div className="flex justify-between items-center mb-4 px-6 pt-6 sticky top-0 z-10 bg-card">
        <h2 className="text-[18px] font-medium text-foreground">Recent Transactions</h2>
      </div>

      <div className="flex-1 overflow-y-auto space-y-0 text-foreground max-h-[350px]">
        {transactions.length === 0 ? (
          <div className="text-muted-foreground text-sm p-4 text-center">No recent transactions.</div>
        ) : (
          <div className="space-y-1">
            {transactions.map((t, i) => (
              <TransactionItem key={`${t.id}-${i}`} transaction={t} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function TransactionItem({ transaction }: { transaction: LedgerlyRecentTx }) {
  const isInbound = transaction.direction === 'inbound'
  const dateObj = new Date(transaction.date)
  const dateLabel = isNaN(dateObj.getTime()) ? transaction.date : format(dateObj, 'MMM dd')

  return (
    <div className="group flex items-center justify-between p-4 hover:bg-muted/50 transition-all cursor-default border-b border-border last:border-0 border-l-2 border-l-transparent hover:border-l-primary">
      <div className="flex items-center gap-4">
        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center border border-border transition-colors">
          {isInbound ? (
            <ArrowDownLeft className="text-emerald-600 dark:text-emerald-400" size={18} />
          ) : (
            <ArrowUpRight className="text-muted-foreground" size={18} />
          )}
        </div>

        <div>
          <p className="text-[14px] font-medium text-foreground mb-0.5">{transaction.name}</p>
          <p className="text-[12px] text-muted-foreground">
            {dateLabel} • {transaction.type}
          </p>
        </div>
      </div>

      <div className="text-right">
        <span
          className={`text-[14px] font-medium tracking-tight ${
            isInbound ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'
          }`}
        >
          {isInbound ? '+' : '-'}₹{Number(transaction.amount || 0).toLocaleString('en-IN')}
        </span>
      </div>
    </div>
  )
}
