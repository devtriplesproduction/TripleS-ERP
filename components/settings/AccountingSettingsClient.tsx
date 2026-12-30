'use client'

import { useState, useEffect } from 'react'
import { Settings, Tags, FileText } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { AccountingCategoriesSettingsCard } from '@/components/settings/AccountingCategoriesSettingsCard'
import { TermsTemplatesSettingsCard } from '@/components/settings/TermsTemplatesSettingsCard'
import type { AccountingCategorySettings } from '@/lib/actions/ledgerly-accounting'
import type { AccountingTermsTemplate } from '@/types/accounting'
import { cn } from '@/lib/utils'

interface AccountingSettingsClientProps {
  initialCategories: AccountingCategorySettings
  initialTemplates: AccountingTermsTemplate[]
  initialTab?: 'categories' | 'terms'
}

export function AccountingSettingsClient({
  initialCategories,
  initialTemplates,
  initialTab = 'categories',
}: AccountingSettingsClientProps) {
  const [activeTab, setActiveTab] = useState<'categories' | 'terms'>(initialTab)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const tabParam = params.get('tab')
    if (tabParam === 'terms' || tabParam === 'categories') {
      setActiveTab(tabParam)
    }
  }, [])

  const handleTabChange = (tab: 'categories' | 'terms') => {
    setActiveTab(tab)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', tab)
      window.history.replaceState({}, '', url.toString())
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Settings"
        subtitle={
          activeTab === 'categories'
            ? 'Manage category dropdown options for income and expense entries'
            : 'Create and manage reusable Terms & Conditions templates for invoices'
        }
        icon={Settings}
        actions={
          <div className="inline-flex items-center h-9 p-1 rounded-xl bg-muted/40 border border-border/70 gap-1">
            <button
              type="button"
              onClick={() => handleTabChange('categories')}
              className={cn(
                'inline-flex items-center gap-1.5 h-7 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'categories'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Tags className="w-3.5 h-3.5 text-primary" />
              Category Dropdowns
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('terms')}
              className={cn(
                'inline-flex items-center gap-1.5 h-7 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'terms'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <FileText className="w-3.5 h-3.5 text-primary" />
              Terms &amp; Conditions
            </button>
          </div>
        }
      />

      {activeTab === 'categories' ? (
        <AccountingCategoriesSettingsCard initialCategories={initialCategories} />
      ) : (
        <TermsTemplatesSettingsCard initialTemplates={initialTemplates} />
      )}
    </div>
  )
}
