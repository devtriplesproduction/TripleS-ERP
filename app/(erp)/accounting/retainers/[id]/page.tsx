import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { getRetainerContractById } from '@/lib/actions/accounting'
import { RetainerManageView } from '@/components/accounting/RetainerManageView'

interface PageProps {
  params: Promise<{
    id: string
  }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params
  const res = await getRetainerContractById(id)
  if (!res.success || !res.data) {
    return {
      title: 'Contract Details | TripleS ERP',
    }
  }

  return {
    title: `${res.data.contract_name} – Manage Recurring Income | TripleS ERP`,
    description: `Manage pricing version history and billing records for ${res.data.contract_name}.`,
  }
}

export default async function RetainerManagePage({ params }: PageProps) {
  await requireRole('/accounting')
  const { id } = await params

  const res = await getRetainerContractById(id)
  if (!res.success || !res.data) {
    notFound()
  }

  return <RetainerManageView initialContract={res.data} />
}
