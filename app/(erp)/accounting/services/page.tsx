import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getLedgerlyServicesAction } from '@/lib/actions/ledgerly-accounting'
import { LedgerlyServicesView } from '@/components/accounting/ledgerly/LedgerlyServicesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Service Categories | TripleS ERP',
  description: 'Manage your service offerings and lifetime income per service',
}

export default async function AccountingServicesPage() {
  await requireRole('/accounting')

  const res = await getLedgerlyServicesAction()
  const initialServices = res.data?.services || []
  const initialStats = res.data?.stats || {}

  return <LedgerlyServicesView initialServices={initialServices} initialStats={initialStats} />
}
