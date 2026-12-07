import { createClient } from '@/lib/supabase/server'
import { getCompOffBalance, getCompOffOverview } from '@/lib/actions/compoff'
import { LeaveClientPage } from '@/components/hr/leave/LeaveClientPage'
import { requireRole } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Leave & Comp-Off Management | TripleS ERP',
  description: 'Submit leave requests, check comp-off balance, and review team absences',
}

export default async function LeaveManagementPage() {
  const user = await requireRole('/leave')
  const supabase = await createClient()

  const isSuperAdmin = user.role === 'Admin'
  const isHR = user.role === 'HR'
  const canApprove = isSuperAdmin || isHR

  // Look up linked employee_onboarding record and employment_type
  let employeeId = user.onboarding_id || ''
  let employmentType: string | null = null

  const empPromise = employeeId
    ? supabase
        .from('employee_onboarding')
        .select('id, employment_type')
        .eq('id', employeeId)
        .maybeSingle()
    : user.employee_id
      ? supabase
          .from('employee_onboarding')
          .select('id, employment_type')
          .eq('employee_id_number', user.employee_id)
          .maybeSingle()
      : user.email
        ? supabase
            .from('employee_onboarding')
            .select('id, employment_type')
            .eq('email', user.email)
            .maybeSingle()
        : Promise.resolve({ data: null as any })

  const leavesPromise = supabase
    .from('leave_requests')
    .select(`
      *,
      employee:employee_onboarding!leave_requests_employee_id_fkey(first_name, last_name, email, department)
    `)
    .order('start_date', { ascending: false })
    .order('created_at', { ascending: false })

  const [empRes, leavesRes, initialCompOffBalance, compOffOverview] = await Promise.all([
    empPromise,
    leavesPromise,
    employeeId ? getCompOffBalance(employeeId) : Promise.resolve(null),
    canApprove ? getCompOffOverview().catch(() => null) : Promise.resolve(null),
  ])

  const empRecord = empRes?.data
  if (!employeeId && empRecord?.id) {
    employeeId = empRecord.id
  }
  employmentType = empRecord?.employment_type || null

  const { data: allLeaves, error } = leavesRes

  if (error) {
    console.error('Failed to fetch leaves:', error)
  }

  const leavesList = allLeaves || []
  const myLeaves = leavesList.filter((l) =>
    (employeeId && l.employee_id === employeeId) ||
    (user.id && l.employee_id === user.id) ||
    (user.employee_id && l.employee_id === user.employee_id)
  )

  // Leaves to approve based on role
  let leavesToApprove: any[] = []
  if (isSuperAdmin) {
    leavesToApprove = leavesList
  } else if (isHR) {
    leavesToApprove = leavesList.filter((l) => 
      (!employeeId || l.employee_id !== employeeId) &&
      (!user.id || l.employee_id !== user.id) &&
      (!user.employee_id || l.employee_id !== user.employee_id)
    )
  }

  const compOffBalance =
    initialCompOffBalance !== null
      ? initialCompOffBalance
      : employeeId
        ? await getCompOffBalance(employeeId)
        : 0

  return (
    <div className="max-w-7xl mx-auto">
      <LeaveClientPage
        myLeaves={myLeaves}
        canApprove={canApprove}
        leavesToApprove={leavesToApprove}
        isHR={isHR}
        compOffBalance={compOffBalance}
        isSuperAdmin={isSuperAdmin}
        currentEmployeeId={employeeId}
        employmentType={employmentType}
        initialCompOffOverview={compOffOverview}
      />
    </div>
  )
}
