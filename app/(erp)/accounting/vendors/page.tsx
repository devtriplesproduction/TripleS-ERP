import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getVendors, getExpenseRecords } from '@/lib/actions/accounting'
import { LedgerlyVendorPaymentsView } from '@/components/accounting/ledgerly/LedgerlyVendorPaymentsView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Vendor Payments | TripleS ERP',
  description: 'Manage vendor directory, track payables, and record vendor payouts',
}

export default async function VendorsPage() {
  await requireRole('/accounting')

  const [vendorsRes, expensesRes] = await Promise.all([
    getVendors().catch(() => ({ success: false, data: [] })),
    getExpenseRecords().catch(() => ({ success: false, data: [] })),
  ])

  return (
    <LedgerlyVendorPaymentsView
      initialVendors={vendorsRes.data || []}
      initialExpenses={expensesRes.data || []}
    />
  )
}
