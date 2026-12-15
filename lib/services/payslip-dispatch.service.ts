import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'
import { createAdminClient } from '@/lib/supabase/server'

export type PayslipEmailStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED'
export type PayslipNotificationStatus = 'PENDING' | 'SENT' | 'FAILED'

export interface PayslipDispatchRecord {
  id: string
  payroll_run_id: string | null
  year: number
  month: number
  employee_id: string
  user_id: string | null
  employee_name: string | null
  recipient_email: string | null
  sender_email: string
  net_salary: number
  email_status: PayslipEmailStatus
  notification_status: PayslipNotificationStatus
  error_message: string | null
  sent_at: string | null
  retried_count: number
  triggered_by: string | null
  created_at: string
  updated_at: string
}

const PAYSLIP_DISPATCH_COLUMNS =
  'id, payroll_run_id, year, month, employee_id, user_id, employee_name, recipient_email, sender_email, net_salary, email_status, notification_status, error_message, sent_at, retried_count, triggered_by, created_at, updated_at'

export const MANDATORY_PAYSLIP_SENDER_EMAIL = 'hr@triplesproduction.com'

const FALLBACK_DIR = path.join(process.cwd(), 'scratch')
const DISPATCH_FILE = 'payroll_payslip_dispatches_store.json'
const TEST_DISPATCH_FILE = 'payroll_payslip_dispatches_test_store.json'

function isTestRuntime(): boolean {
  return process.env.VITEST === 'true' || process.env.NODE_ENV === 'test'
}

function getDispatchFilePath(): string {
  return path.join(FALLBACK_DIR, isTestRuntime() ? TEST_DISPATCH_FILE : DISPATCH_FILE)
}

function ensureStoreDir(): void {
  if (!fs.existsSync(FALLBACK_DIR)) {
    fs.mkdirSync(FALLBACK_DIR, { recursive: true })
  }
}

function readFallbackDispatches(): PayslipDispatchRecord[] {
  try {
    ensureStoreDir()
    const parsed = readJsonStoreSync<PayslipDispatchRecord[]>(getDispatchFilePath(), [])
    return Array.isArray(parsed) ? parsed : []
  } catch (err) {
    console.warn('[PayslipDispatchStore] Failed to read fallback store:', err)
    return []
  }
}

function writeFallbackDispatches(records: PayslipDispatchRecord[]): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(getDispatchFilePath(), records)
  } catch (err) {
    console.warn('[PayslipDispatchStore] Failed to write fallback store:', err)
  }
}

export function resetPayslipDispatchesForTesting(year?: number, month?: number): void {
  if (year === undefined || month === undefined) {
    writeFallbackDispatches([])
    return
  }
  const filtered = readFallbackDispatches().filter(
    (r) => !(Number(r.year) === Number(year) && Number(r.month) === Number(month))
  )
  writeFallbackDispatches(filtered)
}

export async function getPayslipDispatchesForMonth(
  year: number,
  month: number
): Promise<PayslipDispatchRecord[]> {
  try {
    const supabase = await createAdminClient()
    const { data, error } = await supabase
      .from('payroll_payslip_dispatches')
      .select(PAYSLIP_DISPATCH_COLUMNS)
      .eq('year', year)
      .eq('month', month)
      .order('employee_name', { ascending: true })

    if (!error && Array.isArray(data) && data.length > 0) {
      return data as PayslipDispatchRecord[]
    }
  } catch {
    // Fall back to JSON store
  }

  return readFallbackDispatches()
    .filter((r) => Number(r.year) === Number(year) && Number(r.month) === Number(month))
    .sort((a, b) => (a.employee_name || '').localeCompare(b.employee_name || ''))
}

export async function getPayslipDispatchesForUser(
  userId: string,
  employeeId?: string | null
): Promise<PayslipDispatchRecord[]> {
  const matchSet = new Set<string>([userId])
  if (employeeId) matchSet.add(employeeId)

  const results: PayslipDispatchRecord[] = []
  const seenKey = new Set<string>()
  const pushUnique = (row: PayslipDispatchRecord) => {
    const key = `${row.year}-${row.month}-${row.employee_id}`
    if (!seenKey.has(key)) {
      seenKey.add(key)
      results.push(row)
    }
  }

  try {
    const supabase = await createAdminClient()
    const filters = [`user_id.eq.${userId}`, `employee_id.eq.${userId}`]
    if (employeeId) {
      filters.push(`employee_id.eq.${employeeId}`)
    }
    const { data, error } = await supabase
      .from('payroll_payslip_dispatches')
      .select(PAYSLIP_DISPATCH_COLUMNS)
      .or(filters.join(','))
      .order('updated_at', { ascending: false })
      .limit(24)

    if (!error && Array.isArray(data)) {
      for (const row of data as PayslipDispatchRecord[]) {
        pushUnique(row)
      }
    }
  } catch {
    // Fall back to JSON store below
  }

  // Always merge local fallback store (safe for local dev when table is unmigrated)
  for (const row of readFallbackDispatches()) {
    if (
      (row.user_id && matchSet.has(row.user_id)) ||
      (row.employee_id && matchSet.has(row.employee_id))
    ) {
      pushUnique(row)
    }
  }

  return results.sort(
    (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime()
  )
}

export async function getPayslipDispatchByEmployee(
  year: number,
  month: number,
  employeeId: string
): Promise<PayslipDispatchRecord | null> {
  try {
    const supabase = await createAdminClient()
    const { data, error } = await supabase
      .from('payroll_payslip_dispatches')
      .select(PAYSLIP_DISPATCH_COLUMNS)
      .eq('year', year)
      .eq('month', month)
      .eq('employee_id', employeeId)
      .maybeSingle()

    if (!error && data) {
      return data as PayslipDispatchRecord
    }
  } catch {
    // Fall back to JSON store
  }

  const fallback = readFallbackDispatches().find(
    (r) =>
      Number(r.year) === Number(year) &&
      Number(r.month) === Number(month) &&
      r.employee_id === employeeId
  )
  return fallback || null
}

export interface UpsertPayslipDispatchInput {
  payroll_run_id?: string | null
  year: number
  month: number
  employee_id: string
  user_id?: string | null
  employee_name?: string | null
  recipient_email?: string | null
  net_salary: number
  email_status: PayslipEmailStatus
  notification_status: PayslipNotificationStatus
  error_message?: string | null
  sent_at?: string | null
  incrementRetry?: boolean
  triggered_by?: string | null
}

export async function upsertPayslipDispatch(
  input: UpsertPayslipDispatchInput
): Promise<PayslipDispatchRecord> {
  const now = new Date().toISOString()
  const existing = await getPayslipDispatchByEmployee(input.year, input.month, input.employee_id)

  const record: PayslipDispatchRecord = {
    id: existing?.id || crypto.randomUUID(),
    payroll_run_id: input.payroll_run_id ?? existing?.payroll_run_id ?? null,
    year: Number(input.year),
    month: Number(input.month),
    employee_id: input.employee_id,
    user_id: input.user_id ?? existing?.user_id ?? null,
    employee_name: input.employee_name ?? existing?.employee_name ?? null,
    recipient_email: input.recipient_email ?? existing?.recipient_email ?? null,
    sender_email: MANDATORY_PAYSLIP_SENDER_EMAIL,
    net_salary: Number(input.net_salary || 0),
    email_status: input.email_status,
    notification_status: input.notification_status,
    error_message: input.error_message !== undefined ? input.error_message : (existing?.error_message ?? null),
    sent_at: input.sent_at !== undefined ? input.sent_at : (existing?.sent_at ?? null),
    retried_count: input.incrementRetry
      ? (existing?.retried_count || 0) + 1
      : (existing?.retried_count || 0),
    triggered_by: input.triggered_by ?? existing?.triggered_by ?? null,
    created_at: existing?.created_at || now,
    updated_at: now,
  }

  // Persist to Supabase if table exists
  try {
    const supabase = await createAdminClient()
    const upsertQuery = supabase
      .from('payroll_payslip_dispatches')
      .upsert(record, { onConflict: 'year,month,employee_id' })

    const { error } =
      typeof (upsertQuery as any).select === 'function'
        ? await (upsertQuery as any).select(PAYSLIP_DISPATCH_COLUMNS).maybeSingle()
        : await upsertQuery

    if (error) {
      // Log quietly; fallback store keeps data available in local dev / unmigrated environments
      if (error.code !== 'PGRST205' && error.code !== '42P01') {
        console.warn('[PayslipDispatchStore] Supabase upsert warning:', error.message)
      }
    }
  } catch {
    // Non-fatal fallback
  }

  // Write-through to fallback JSON store (test/dev safety)
  const all = readFallbackDispatches()
  const idx = all.findIndex(
    (r) =>
      Number(r.year) === Number(record.year) &&
      Number(r.month) === Number(record.month) &&
      r.employee_id === record.employee_id
  )
  if (idx >= 0) {
    all[idx] = record
  } else {
    all.push(record)
  }
  writeFallbackDispatches(all)

  return record
}
