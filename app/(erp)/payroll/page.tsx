import { PayrollClientPage } from '@/components/hr/payroll/PayrollClientPage'
import { EmployeePayrollClientPage } from '@/components/hr/payroll/EmployeePayrollClientPage'
import { HRPayrollTabs } from '@/components/hr/payroll/HRPayrollTabs'
import { getEmployees } from '@/lib/actions/onboarding'
import { requireRole } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Payroll Management | TripleS ERP',
  description: 'Manage and view employee compensation, salary structures, and monthly disbursement calculations',
}

export default async function PayrollPage() {
  const user = await requireRole('/payroll')

  if (user.role === 'HR') {
    const employees = await getEmployees()
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <HRPayrollTabs title="Payroll Management" initialEmployees={employees} user={user} />
      </div>
    )
  }

  // Admin gets the full management interface (completely untouched)
  if (user.role === 'Admin') {
    const employees = await getEmployees()
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <PayrollClientPage title="Payroll Management" initialEmployees={employees} />
      </div>
    )
  }

  // Normal Employee role gets strictly read-only "My Payroll" view
  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <EmployeePayrollClientPage user={user} />
    </div>
  )
}

