export type CampaignStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED'

export type CampaignExpenseCategory = 'TRAVEL' | 'ACCOMMODATION' | 'FOOD' | 'OTHER'

export type CampaignPaymentMethod = 'ONLINE' | 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
}

export const CAMPAIGN_CATEGORY_LABELS: Record<CampaignExpenseCategory, string> = {
  TRAVEL: 'Travel',
  ACCOMMODATION: 'Accommodation',
  FOOD: 'Food',
  OTHER: 'Other Expense',
}

export const CAMPAIGN_PAYMENT_METHOD_LABELS: Record<CampaignPaymentMethod, string> = {
  ONLINE: 'Online',
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank Transfer',
}

export interface AccountingCampaign {
  id: string
  name: string
  client_id: string | null
  client_name: string | null
  total_budget: number
  start_date: string
  end_date: string
  status: CampaignStatus
  travel_budget: number
  accommodation_budget: number
  food_budget: number
  other_budget: number
  created_by: string
  created_at: string
  updated_at: string
}

export interface AccountingCampaignExpense {
  id: string
  campaign_id: string
  expense_date: string
  category: CampaignExpenseCategory
  description: string
  amount: number
  payment_method: CampaignPaymentMethod
  created_by: string
  created_at: string
  updated_at: string
}

export interface CampaignCategoryBreakdown {
  category: CampaignExpenseCategory
  label: string
  allocated: number
  spent: number
  remaining: number
  percentOfTotalSpent: number
  utilizationPercent: number
}

export interface CampaignWithStats extends AccountingCampaign {
  spent: number
  remaining: number
  spentPercent: number
  expenseCount: number
  breakdown: Record<CampaignExpenseCategory, CampaignCategoryBreakdown>
}

export interface CampaignDetailPayload {
  campaign: CampaignWithStats
  expenses: AccountingCampaignExpense[]
  clients: Array<{ id: string; name: string }>
}

export interface CampaignsListPayload {
  campaigns: CampaignWithStats[]
  clients: Array<{ id: string; name: string }>
}
