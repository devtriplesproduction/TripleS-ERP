import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default function RetainersPage() {
  redirect('/accounting/income?tab=recurring')
}

