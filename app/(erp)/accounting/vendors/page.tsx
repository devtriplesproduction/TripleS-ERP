import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getVendors, getExpenseRecords, getBankAccounts } from '@/lib/actions/accounting'
import { LedgerlyVendorPaymentsView } from '@/components/accounting/ledgerly/LedgerlyVendorPaymentsView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Vendor Payments | TripleS ERP',
  description: 'Manage vendor directory, track payables, and record vendor payouts',
}

export default async function VendorsPage() {
  await requireRole('/accounting')

  const [vendorsRes, expensesRes, banksRes] = await Promise.all([
    getVendors().catch(() => ({ success: false, data: [] })),
    getExpenseRecords().catch(() => ({ success: false, data: [] })),
    getBankAccounts().catch(() => ({ success: false, data: [] })),
  ])

  const activeBanks = (banksRes.data || []).filter((b) => b.status === 'Active')

  return (
    <LedgerlyVendorPaymentsView
      initialVendors={vendorsRes.data || []}
      initialExpenses={expensesRes.data || []}
      bankAccounts={activeBanks}
    />
  )
}
