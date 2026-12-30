import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getAccountingCategorySettingsAction } from '@/lib/actions/ledgerly-accounting'
import { getTermsTemplatesAction } from '@/lib/actions/accounting-terms'
import { AccountingSettingsClient } from '@/components/settings/AccountingSettingsClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Accounting Settings | TripleS ERP',
  description: 'Configure accounting category dropdowns for income and expenses',
}

export default async function AccountingSettingsPage() {
  await requireRole('/accounting')
  const [res, termsRes] = await Promise.all([
    getAccountingCategorySettingsAction().catch(() => ({
      success: false,
      data: undefined,
    })),
    getTermsTemplatesAction().catch(() => ({
      success: false,
      data: [],
    })),
  ])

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
    <AccountingSettingsClient
      initialCategories={initialCategories}
      initialTemplates={termsRes.data || []}
    />
  )
}
