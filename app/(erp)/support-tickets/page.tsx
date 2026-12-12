import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { isAdminRole, normalizeDepartmentKey } from '@/config/departments'
import { getErpTicketsAction } from '@/lib/actions/support-tickets'
import { SupportTicketsClient } from '@/components/support-tickets/SupportTicketsClient'
import type { ErpTicketViewerContext } from '@/types/support-tickets'

export const metadata: Metadata = {
  title: 'Feature & Bug Tickets | TripleS ERP',
  description: 'Submit internal ERP feature requests and bug reports and track approval and resolution progress.',
}

export const dynamic = 'force-dynamic'

export default async function SupportTicketsPage() {
  const user = await requireRole('/support-tickets')

  const isAdmin = isAdminRole(user.role)
  const isDevMember = normalizeDepartmentKey(user.department) === 'development'
  const isDevHod = Boolean(user.is_hod) && isDevMember

  const fallbackViewer: ErpTicketViewerContext = {
    userId: user.id,
    role: user.role,
    isAdmin,
    isDevHod,
    isDevMember,
    canViewAll: isAdmin || isDevHod,
    canTriage: isAdmin || isDevHod,
  }

  const res = await getErpTicketsAction()

  return (
    <SupportTicketsClient
      initialTickets={res.success && res.data ? res.data.tickets : []}
      initialStats={
        res.success && res.data
          ? res.data.stats
          : {
              openBugs: 0,
              pendingFeatureApprovals: 0,
              activeDevWork: 0,
              resolved: 0,
              total: 0,
            }
      }
      viewer={res.success && res.data ? res.data.viewer : fallbackViewer}
    />
  )
}
