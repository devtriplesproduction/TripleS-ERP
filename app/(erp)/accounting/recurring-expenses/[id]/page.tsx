import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getRecurringExpenseById, getVendors } from '@/lib/actions/accounting'
import { LedgerlyRecurringExpenseDetailView } from '@/components/accounting/ledgerly/LedgerlyRecurringExpenseDetailView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Recurring Expense Details | TripleS ERP',
  description: 'Manage recurring expense price versions and payment schedule',
}

export default async function AccountingRecurringExpenseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireRole('/accounting')
  const { id } = await params

  const [res, vendorsRes] = await Promise.all([
    getRecurringExpenseById(id),
    getVendors().catch(() => ({ success: false, data: [] })),
  ])
  if (!res.success || !res.data) {
    notFound()
  }

  const rule = res.data
  const vendors = vendorsRes.data || []
  const matchedVendor =
    vendors.find(
      (v) =>
        (rule.vendor_id && v.id === rule.vendor_id) ||
        (rule.vendor_name && v.name.trim().toLowerCase() === rule.vendor_name.trim().toLowerCase())
    ) || null

  return <LedgerlyRecurringExpenseDetailView initialRule={rule} vendor={matchedVendor} />
}
