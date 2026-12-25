'use client'

import { useState } from 'react'
import { Wallet, Landmark, TrendingUp, Banknote } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { PettyCashTab } from './petty-cash/PettyCashTab'
import { LoansTab } from './loans/LoansTab'
import { InvestmentsTab } from './investments/InvestmentsTab'
import type {
  InvestmentsPayload,
  LoansPayload,
  PettyCashPayload,
  TreasuryTabKey,
} from '@/types/accounting-treasury'

interface TreasuryHubClientProps {
  initialTab: TreasuryTabKey
  initialPettyCash: PettyCashPayload
  initialLoans: LoansPayload
  initialInvestments: InvestmentsPayload
}

const TABS: Array<{ key: TreasuryTabKey; label: string; icon: typeof Wallet }> = [
  { key: 'petty-cash', label: 'Petty Cash', icon: Banknote },
  { key: 'loans', label: 'Loan Management', icon: Landmark },
  { key: 'investments', label: 'Investments', icon: TrendingUp },
]

export function TreasuryHubClient({
  initialTab,
  initialPettyCash,
  initialLoans,
  initialInvestments,
}: TreasuryHubClientProps) {
  const [activeTab, setActiveTab] = useState<TreasuryTabKey>(initialTab)

  const handleTabChange = (nextTab: TreasuryTabKey) => {
    setActiveTab(nextTab)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', nextTab)
      window.history.replaceState(null, '', url.toString())
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Treasury & Capital"
        subtitle="Manage petty cash boxes, loan EMIs & schedules, and company investments."
        icon={Wallet}
        actions={
          <div className="inline-flex flex-wrap items-center min-h-9 p-1 rounded-lg bg-muted/40 border border-border/60 gap-1">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleTabChange(tab.key)}
                  className={cn(
                    'inline-flex items-center gap-2 px-3.5 h-7 rounded-md text-xs font-semibold transition-all cursor-pointer',
                    isActive
                      ? 'bg-background text-foreground shadow-xs border border-border/60'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', isActive && 'text-primary')} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        }
      />

      {/* Separated Module Panels */}
      {activeTab === 'petty-cash' && <PettyCashTab initialData={initialPettyCash} />}
      {activeTab === 'loans' && <LoansTab initialData={initialLoans} />}
      {activeTab === 'investments' && <InvestmentsTab initialData={initialInvestments} />}
    </div>
  )
}
