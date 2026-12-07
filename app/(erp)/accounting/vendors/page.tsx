import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getVendors, getVendorAPAgingAction } from '@/lib/actions/accounting'
import { VendorsView } from '@/components/accounting/VendorsView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Vendors & Accounts Payable | TripleS ERP',
  description: 'Manage vendor directory and analyze accounts payable aging schedules',
}

export default async function VendorsPage() {
  await requireRole('/accounting')

  const [vendorsRes, agingRes] = await Promise.all([
    getVendors(),
    getVendorAPAgingAction(),
  ])

  const initialVendors = vendorsRes.data || []
  const initialAging = agingRes.data || {
    asOfDate: new Date().toISOString().slice(0, 10),
    items: [],
    totalOutstanding: 0,
    totalCurrent: 0,
    total1To30: 0,
    total31To60: 0,
    total61To90: 0,
    totalOver90: 0,
  }

  return (
    <VendorsView
      initialVendors={initialVendors}
      initialAging={initialAging}
    />
  )
}
