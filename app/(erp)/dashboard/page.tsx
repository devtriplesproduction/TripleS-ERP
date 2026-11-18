import { requireRole } from '@/lib/auth'
import { getDashboardAnnouncements } from '@/lib/actions/announcements'
import { getMyTasks } from '@/lib/actions/tasks'
import { getMyProjects, getProjects } from '@/lib/actions/projects'
import { getTopContributorData } from '@/lib/actions/top-contributor'
import { getAccountingDashboardData } from '@/lib/actions/accounting'
import { getClients } from '@/lib/actions/clients'
import {
  getContentItems,
  getContentTypes,
  getContentEmployees,
} from '@/lib/actions/content-management'
import { UnifiedDashboardView } from '@/components/dashboard/UnifiedDashboardView'

export default async function DashboardPage() {
  const user = await requireRole('/dashboard')
  const isAdmin = user.role === 'Admin'
  const isPrince = Boolean(
    user.email?.toLowerCase().includes('prince') ||
    user.employee_name?.toLowerCase().includes('prince') ||
    user.employee_id === 'EMP-001'
  )
  const isContentHod = Boolean(user.is_hod && user.department?.toLowerCase() === 'content')
  const isContentDept = Boolean(user.department?.toLowerCase() === 'content')
  const canAccessContent = isAdmin || user.role === 'Manager' || isContentHod || isContentDept || isPrince

  const [
    announcementsRes,
    myTasksRes,
    myProjectsRes,
    topContributorRes,
    accountingRes,
    clientsRes,
    contentItemsRes,
    contentTypesRes,
    contentEmployeesRes,
    allProjectsRes,
  ] = await Promise.all([
    getDashboardAnnouncements(),
    getMyTasks(),
    getMyProjects(),
    isAdmin ? getTopContributorData() : Promise.resolve(null),
    getAccountingDashboardData().catch(() => ({ success: false, data: undefined })),
    getClients().catch(() => ({ success: false, data: [] })),
    canAccessContent ? getContentItems().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canAccessContent ? getContentTypes().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    canAccessContent ? getContentEmployees().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: false, data: [] }),
    getProjects().catch(() => ({ success: false, data: [] })),
  ])

  const { announcements } = announcementsRes
  const taskData = myTasksRes.data
  const myProjects = myProjectsRes.data || []
  const allProjects = allProjectsRes?.data || []
  const topContributorData = topContributorRes?.data

  const accountingData = accountingRes?.data || {
    totalIncome: 0,
    totalExpenses: 0,
    netBalance: 0,
    bankAccountBalance: 0,
    activeBankAccountsCount: 0,
    pendingIncomeCount: 0,
    pendingExpensesCount: 0,
    recentTransactions: [],
    monthlyBreakdown: [],
    topExpenseCategories: [],
    topIncomeCategories: [],
    bankAccounts: [],
  }

  const existingClients = (clientsRes?.data || []).map((c: any) => ({
    id: c.id,
    name: c.name,
  }))

  return (
    <UnifiedDashboardView
      user={user}
      announcements={announcements}
      myProjects={myProjects}
      allProjects={allProjects}
      taskData={taskData}
      topContributorData={topContributorData}
      accountingData={accountingData}
      existingClients={existingClients}
      contentItems={contentItemsRes?.data || []}
      contentTypes={contentTypesRes?.data || []}
      contentEmployees={contentEmployeesRes?.data || []}
    />
  )
}
