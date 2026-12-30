import { getEmployees } from '@/lib/actions/onboarding'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/PageHeader'
import { AddEmployeeModal } from '@/components/hr/onboarding/add-employee-modal'
import { OnboardingTable } from '@/components/hr/onboarding/onboarding-table'
import { Users, ShieldCheck, Clock } from 'lucide-react'
import { requireRole } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Employees Directory | TripleS ERP',
  description: 'Manage staff records, onboarding lifecycle, and employee profiles',
}

export default async function EmployeesPage() {
  await requireRole('/employees')
  const supabase = await createClient()
  const [employees, { count: adminsCount }] = await Promise.all([
    getEmployees(undefined, true),
    supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .in('role', ['Admin', 'HR']),
  ])

  const total = employees.length
  const activeAccounts = employees.filter(
    (e) => e.employment_status === 'Active' || e.employment_status === 'Probation'
  ).length
  const admins = adminsCount || 0

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <PageHeader
        title="Employees Directory"
        subtitle="Staff directory and employee records"
        icon={Users}
        actions={<AddEmployeeModal />}
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-4">
        {/* TOTAL STAFF */}
        <div className="bg-card border border-border rounded-xl p-3 md:p-5 flex items-center gap-2.5 md:gap-4 shadow-sm min-w-0">
          <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-input flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 md:w-6 md:h-6 text-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] md:text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
              Total Staff
            </p>
            <h3 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">{total}</h3>
          </div>
        </div>

        {/* ACTIVE WORKFORCE */}
        <div className="bg-card border border-border rounded-xl p-3 md:p-5 flex items-center gap-2.5 md:gap-4 shadow-sm min-w-0">
          <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-input flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 md:w-6 md:h-6 text-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] md:text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
              <span className="md:hidden">Active Staff</span>
              <span className="hidden md:inline">Active / In Service</span>
            </p>
            <h3 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">{activeAccounts}</h3>
          </div>
        </div>

        {/* SYSTEM ADMINISTRATORS */}
        <div className="col-span-2 md:col-span-1 bg-card border border-border rounded-xl px-3.5 py-2.5 md:p-5 flex items-center justify-between md:justify-start gap-3 md:gap-4 shadow-sm min-w-0">
          <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
            <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-input flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 md:w-6 md:h-6 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] md:text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
                Management & HR
              </p>
              <h3 className="hidden md:block text-2xl font-bold tracking-tight text-foreground">{admins}</h3>
            </div>
          </div>
          <h3 className="md:hidden text-xl font-bold tracking-tight text-foreground shrink-0">{admins}</h3>
        </div>
      </div>

      {/* Employee List Table */}
      <OnboardingTable employees={employees} />
    </div>
  )
}
