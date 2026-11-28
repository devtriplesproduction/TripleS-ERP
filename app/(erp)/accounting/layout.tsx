import { ReactNode } from 'react'
import { forbidden } from 'next/navigation'
import { requireAuth, requireRole } from '@/lib/auth'
import { isDashboardViewBlocked } from '@/config/dashboard'

export default async function AccountingLayout({ children }: { children: ReactNode }) {
  const user = await requireAuth()

  if (isDashboardViewBlocked(user, 'ACCOUNTING')) {
    forbidden()
  }

  await requireRole('/accounting')

  return <>{children}</>
}
