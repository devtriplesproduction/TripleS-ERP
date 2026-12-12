import { Metadata } from 'next'
import { Settings } from 'lucide-react'
import { requireRole } from '@/lib/auth'
import { PageHeader } from '@/components/PageHeader'
import { getAccountingCategorySettingsAction } from '@/lib/actions/ledgerly-accounting'
import { AccountingCategoriesSettingsCard } from '@/components/settings/AccountingCategoriesSettingsCard'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Accounting Settings | TripleS ERP',
  description: 'Configure accounting category dropdowns for income and expenses',
}

export default async function AccountingSettingsPage() {
  await requireRole('/accounting')
  const res = await getAccountingCategorySettingsAction().catch(() => ({
    success: false,
    data: undefined,
  }))

  const initialCategories = res.data || {
    income: [
      'Retainer Services',
      'Project Milestone',
      'Consulting',
      'Maintenance & Support',
      'Other Income',
    ],
    expense: [
      'Fixed Cost',
      'Variable Cost',
      'Recurring',
      'Subscriptions',
      'Software & Tools',
      'Rent & Utilities',
      'Electricity / Light Bill',
      'Marketing & Ads',
      'Payroll & Freelancers',
      'Travel & Meals',
      'Office Supplies',
      'General',
    ],
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Settings"
        subtitle="Manage category dropdown options for income and expense entries"
        icon={Settings}
      />

      <AccountingCategoriesSettingsCard initialCategories={initialCategories} />
    </div>
  )
}
