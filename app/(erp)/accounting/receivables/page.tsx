import { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { getReceivables } from '@/lib/actions/accounting'
import { getInvoices } from '@/lib/actions/accounting-documents'
import { ReceivablesView } from '@/components/accounting/ReceivablesView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Receivables & Collections | TripleS ERP',
  description: 'Manage invoice-driven receivables, overdue aging, and collections.',
}

export default async function ReceivablesPage() {
  await requireRole('/accounting')

  const [res, invoicesRes] = await Promise.all([
    getReceivables(),
    getInvoices(),
  ])

  const initialReceivables = res.data || []
  const initialInvoices = invoicesRes.data || []

  return (
    <ReceivablesView
      initialReceivables={initialReceivables}
      initialInvoices={initialInvoices}
    />
  )
}
