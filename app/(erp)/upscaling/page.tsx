import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth'
import { isAdminRole } from '@/config/departments'
import {
  getMyUpscalingItemsAction,
  getOrganizationUpscalingAuditAction,
  getUpscalingAssignableEmployeesAction,
} from '@/lib/actions/upscaling'
import { getUpscalingPlanningWindow } from '@/lib/utils/upscaling'
import { UpscalingClientPage } from '@/components/upscaling/UpscalingClientPage'

export const metadata: Metadata = {
  title: 'Skill Upscaling | TripleS ERP',
  description: 'Monthly learning plans, time tracking, and HR/Admin upscaling audit.',
}

export const dynamic = 'force-dynamic'

export default async function UpscalingPage() {
  const authUser = await requireRole('/upscaling')
  const isAdmin = isAdminRole(authUser.role)
  const isAuditor = isAdmin || authUser.role === 'HR'
  const defaultWindow = getUpscalingPlanningWindow()

  const [myRes, auditRes, empRes] = await Promise.all([
    !isAdmin
      ? getMyUpscalingItemsAction(defaultWindow.targetYear, defaultWindow.targetMonth)
      : Promise.resolve(null),
    isAuditor
      ? getOrganizationUpscalingAuditAction({
          year: defaultWindow.targetYear,
          month: defaultWindow.targetMonth,
        })
      : Promise.resolve(null),
    isAuditor ? getUpscalingAssignableEmployeesAction() : Promise.resolve(null),
  ])

  return (
    <UpscalingClientPage
      userRole={authUser.role}
      currentUserId={authUser.id}
      initialMyItems={myRes?.success && myRes.data ? myRes.data.items : []}
      initialWindow={myRes?.success && myRes.data ? myRes.data.window : defaultWindow}
      initialAuditData={auditRes && auditRes.success && auditRes.data ? auditRes.data : null}
      assignableEmployees={empRes && empRes.success && empRes.data ? empRes.data : []}
    />
  )
}
