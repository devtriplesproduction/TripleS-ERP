import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { canAccessAccounting } from '@/config/rbac'
import { syncAccountingStoreFromCloud } from '@/lib/utils/accounting-store'

export type AccountingAuthResult =
  | {
      authorized: true
      user: AuthUser
    }
  | {
      authorized: false
      response: {
        success: false
        status: 401 | 403
        error: string
      }
    }

/**
 * Shared server-side guard for every Accounting server action and route.
 * Checks authentication and enforces Admin-only access via centralized RBAC helper.
 */
export async function requireAccountingAdmin(): Promise<AccountingAuthResult> {
  const user = await getCurrentUser()
  if (!user) {
    return {
      authorized: false,
      response: {
        success: false,
        status: 401,
        error: 'Unauthorized: Authentication required',
      },
    }
  }

  if (!canAccessAccounting(user)) {
    return {
      authorized: false,
      response: {
        success: false,
        status: 403,
        error: 'Forbidden: Accounting module is restricted to Admin only.',
      },
    }
  }

  await syncAccountingStoreFromCloud()

  return { authorized: true, user }
}
