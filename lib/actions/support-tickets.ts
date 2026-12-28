'use server'

import crypto from 'crypto'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser, type AuthUser } from '@/lib/auth'
import { isAdminRole, normalizeDepartmentKey } from '@/config/departments'
import { sendBulkNotifications } from '@/lib/services/bulk-notification.service'
import {
  ERP_MODULE_AREAS,
  ERP_TICKET_PRIORITIES,
  ERP_TICKET_SEVERITIES,
  ERP_TICKET_TYPES,
  ERP_TICKET_WORK_STATUSES,
  type ErpTicket,
  type ErpTicketActivity,
  type ErpTicketComment,
  type ErpTicketDetail,
  type ErpTicketDeveloperOption,
  type ErpTicketFilters,
  type ErpTicketListPayload,
  type ErpTicketStats,
  type ErpTicketViewerContext,
  type SupportTicketActionResponse,
} from '@/types/support-tickets'

const TICKET_BUCKET = 'erp-ticket-attachments'
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024 // 5MB
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
])

const WORK_LOCKED_STATUSES = new Set([
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
])

const ERP_TICKET_COLUMNS =
  'id, ticket_code, type, title, description, module_area, priority, severity, status, approval_status, submitted_by, submitter_name, submitter_department, submitter_role, approved_by, approved_at, approval_note, assigned_to, assigned_at, steps_to_reproduce, expected_behavior, actual_behavior, attachment_urls, resolution_note, resolved_by, resolved_at, created_at, updated_at'

const ERP_TICKET_COMMENT_COLUMNS =
  'id, ticket_id, author_id, author_name, author_role, message, created_at'

const ERP_TICKET_ACTIVITY_COLUMNS =
  'id, ticket_id, actor_id, actor_name, actor_role, action_type, summary, metadata, created_at'

function safeRevalidate() {
  try {
    revalidatePath('/support-tickets')
  } catch {
    // Ignore outside Next.js request context (e.g., Vitest)
  }
}

function isDevelopmentDepartment(department?: string | null): boolean {
  return normalizeDepartmentKey(department) === 'development'
}

function isDevelopmentHod(user: AuthUser): boolean {
  return Boolean(user.is_hod) && isDevelopmentDepartment(user.department)
}

function isAdminUser(user: AuthUser): boolean {
  return isAdminRole(user.role)
}

function canViewAllTickets(user: AuthUser): boolean {
  return isAdminUser(user) || isDevelopmentHod(user)
}

function canTriageTickets(user: AuthUser): boolean {
  return isAdminUser(user) || isDevelopmentHod(user)
}

function canViewTicket(user: AuthUser, ticket: Pick<ErpTicket, 'submitted_by' | 'assigned_to'>): boolean {
  if (canViewAllTickets(user)) return true
  if (ticket.submitted_by === user.id) return true
  if (ticket.assigned_to && ticket.assigned_to === user.id) return true
  return false
}

function isFeatureRequestWorkLocked(ticket: Pick<ErpTicket, 'type' | 'approval_status'>): boolean {
  return ticket.type === 'FEATURE_REQUEST' && ticket.approval_status !== 'APPROVED'
}

function buildViewerContext(user: AuthUser): ErpTicketViewerContext {
  const isAdmin = isAdminUser(user)
  const isDevHod = isDevelopmentHod(user)
  const isDevMember = isDevelopmentDepartment(user.department)
  return {
    userId: user.id,
    role: user.role,
    isAdmin,
    isDevHod,
    isDevMember,
    canViewAll: isAdmin || isDevHod,
    canTriage: isAdmin || isDevHod,
  }
}

function formatDisplayName(
  first?: string | null,
  last?: string | null,
  fallback?: string | null
): string {
  const full = `${first || ''} ${last || ''}`.trim()
  return full || fallback || 'Team Member'
}

function isActiveStatus(status?: string | null): boolean {
  const normalized = (status || 'active').trim().toLowerCase()
  return !['inactive', 'terminated', 'resigned', 'deactivated', 'archived'].includes(normalized)
}

function computeStats(tickets: ErpTicket[]): ErpTicketStats {
  let openBugs = 0
  let pendingFeatureApprovals = 0
  let activeDevWork = 0
  let resolved = 0

  for (const t of tickets) {
    if (t.type === 'BUG_REPORT' && (t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'ON_HOLD')) {
      openBugs += 1
    }
    if (t.type === 'FEATURE_REQUEST' && t.approval_status === 'PENDING_APPROVAL') {
      pendingFeatureApprovals += 1
    }
    if (
      (t.type === 'FEATURE_REQUEST' && t.approval_status === 'APPROVED' && ['OPEN', 'IN_PROGRESS', 'ON_HOLD'].includes(t.status)) ||
      (t.type === 'BUG_REPORT' && ['IN_PROGRESS', 'ON_HOLD'].includes(t.status))
    ) {
      activeDevWork += 1
    }
    if (t.status === 'RESOLVED' || t.status === 'CLOSED') {
      resolved += 1
    }
  }

  return {
    openBugs,
    pendingFeatureApprovals,
    activeDevWork,
    resolved,
    total: tickets.length,
  }
}

async function resolveProfileNames(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  userIds: Array<string | null | undefined>
): Promise<Map<string, { name: string; department: string | null }>> {
  const uniqueIds = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))))
  const map = new Map<string, { name: string; department: string | null }>()
  if (uniqueIds.length === 0) return map

  const { data: profiles } = await admin
    .from('profiles')
    .select('id, first_name, last_name, employee_id')
    .in('id', uniqueIds)

  if (!profiles || profiles.length === 0) return map

  const empIds = profiles
    .map((p: any) => p.employee_id)
    .filter((id: unknown): id is string => typeof id === 'string' && Boolean(id))

  const onboardingByEmpId = new Map<string, any>()
  if (empIds.length > 0) {
    const { data: onboardingRows } = await admin
      .from('employee_onboarding')
      .select('employee_id_number, department, first_name, last_name')
      .in('employee_id_number', empIds)
    for (const row of onboardingRows || []) {
      if (row.employee_id_number) {
        onboardingByEmpId.set(row.employee_id_number, row)
      }
    }
  }

  for (const p of profiles as any[]) {
    const onb = p.employee_id ? onboardingByEmpId.get(p.employee_id) : null
    const name = formatDisplayName(
      p.first_name || onb?.first_name,
      p.last_name || onb?.last_name,
      p.employee_id
    )
    map.set(p.id, { name, department: onb?.department || null })
  }

  return map
}

async function enrichTickets(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  rows: any[]
): Promise<ErpTicket[]> {
  if (!rows || rows.length === 0) return []
  const ids: Array<string | null | undefined> = []
  for (const r of rows) {
    ids.push(r.approved_by, r.assigned_to, r.resolved_by)
  }
  const names = await resolveProfileNames(admin, ids)

  return rows.map((r) => ({
    ...r,
    attachment_urls: Array.isArray(r.attachment_urls) ? r.attachment_urls : [],
    approver_name: r.approved_by ? names.get(r.approved_by)?.name || null : null,
    assignee_name: r.assigned_to ? names.get(r.assigned_to)?.name || null : null,
    assignee_department: r.assigned_to ? names.get(r.assigned_to)?.department || null : null,
    resolver_name: r.resolved_by ? names.get(r.resolved_by)?.name || null : null,
  })) as ErpTicket[]
}

async function fetchActiveDevelopmentMembers(
  admin: Awaited<ReturnType<typeof createAdminClient>>
): Promise<ErpTicketDeveloperOption[]> {
  const [{ data: profiles }, { data: onboardingRows }] = await Promise.all([
    admin
      .from('profiles')
      .select('id, first_name, last_name, role, employee_id, is_hod'),
    admin
      .from('employee_onboarding')
      .select('id, employee_id_number, email, first_name, last_name, department, designation, employment_status'),
  ])

  const onbById = new Map<string, any>()
  const onbByEmpId = new Map<string, any>()
  for (const row of onboardingRows || []) {
    if (row.id) onbById.set(String(row.id), row)
    if (row.employee_id_number) onbByEmpId.set(String(row.employee_id_number).trim(), row)
  }

  const developers: ErpTicketDeveloperOption[] = []

  for (const p of (profiles || []) as any[]) {
    const empKey = p.employee_id ? String(p.employee_id).trim() : ''
    const onb = onbById.get(String(p.id)) || (empKey && onbByEmpId.get(empKey)) || null

    if (onb && !isActiveStatus(onb.employment_status)) continue

    const dept = onb?.department || ''
    if (!isDevelopmentDepartment(dept)) continue

    developers.push({
      id: p.id,
      name: formatDisplayName(
        p.first_name || onb?.first_name,
        p.last_name || onb?.last_name,
        onb?.email || p.employee_id
      ),
      department: dept,
      designation: onb?.designation || null,
      employee_id: p.employee_id || null,
    })
  }

  developers.sort((a, b) => a.name.localeCompare(b.name))
  return developers
}

async function resolveAdminAndDevHodUserIds(
  admin: Awaited<ReturnType<typeof createAdminClient>>
): Promise<{ adminIds: string[]; devHodIds: string[] }> {
  try {
    const [{ data: profiles }, { data: onboardingRows }] = await Promise.all([
      admin.from('profiles').select('id, role, employee_id, is_hod'),
      admin
        .from('employee_onboarding')
        .select('id, employee_id_number, department, is_hod, employment_status'),
    ])

    const onbById = new Map<string, any>()
    const onbByEmpId = new Map<string, any>()
    for (const row of onboardingRows || []) {
      if (row.id) onbById.set(String(row.id), row)
      if (row.employee_id_number) onbByEmpId.set(String(row.employee_id_number).trim(), row)
    }

    const adminIds: string[] = []
    const devHodIds: string[] = []

    for (const p of (profiles || []) as any[]) {
      const empKey = p.employee_id ? String(p.employee_id).trim() : ''
      const onb = onbById.get(String(p.id)) || (empKey && onbByEmpId.get(empKey)) || null
      if (onb && !isActiveStatus(onb.employment_status)) continue

      if (isAdminRole(p.role)) {
        adminIds.push(p.id)
      }

      const hodFlag = Boolean(onb?.is_hod ?? p.is_hod)
      if (hodFlag && isDevelopmentDepartment(onb?.department)) {
        devHodIds.push(p.id)
      }
    }

    return { adminIds, devHodIds }
  } catch {
    return { adminIds: [], devHodIds: [] }
  }
}

async function logActivity(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  params: {
    ticketId: string
    actor: AuthUser
    actionType: string
    summary: string
    metadata?: Record<string, unknown>
  }
) {
  await admin.from('erp_ticket_activity').insert({
    ticket_id: params.ticketId,
    actor_id: params.actor.id,
    actor_name: params.actor.employee_name || params.actor.email || 'Team Member',
    actor_role: params.actor.role,
    action_type: params.actionType,
    summary: params.summary,
    metadata: params.metadata || {},
  })
}

async function notifyUsersSafely(userIds: string[], type: string, message: string, idempotencyKey?: string) {
  try {
    const clean = Array.from(new Set(userIds.filter(Boolean)))
    if (clean.length === 0) return
    await sendBulkNotifications({ userIds: clean, type, message, idempotencyKey })
  } catch {
    // Non-blocking optional notification enhancement
  }
}

// ==============================================================================
// ZOD SCHEMAS
// ==============================================================================
const submitTicketSchema = z.object({
  type: z.enum(ERP_TICKET_TYPES),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160, 'Title is too long'),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000, 'Description is too long'),
  module_area: z.enum(ERP_MODULE_AREAS).default('Other'),
  priority: z.enum(ERP_TICKET_PRIORITIES).default('MEDIUM'),
  severity: z.enum(ERP_TICKET_SEVERITIES).nullable().optional(),
  steps_to_reproduce: z.string().trim().max(3000).nullable().optional(),
  expected_behavior: z.string().trim().max(2000).nullable().optional(),
  actual_behavior: z.string().trim().max(2000).nullable().optional(),
  attachment_urls: z.array(z.string().trim().min(1)).max(5).optional(),
})

const reviewFeatureSchema = z.object({
  ticketId: z.string().min(1),
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(1500).optional(),
})

const assignDeveloperSchema = z.object({
  ticketId: z.string().min(1),
  developerId: z.string().min(1).nullable(),
})

const updateStatusSchema = z.object({
  ticketId: z.string().min(1),
  status: z.enum(ERP_TICKET_WORK_STATUSES),
  priority: z.enum(ERP_TICKET_PRIORITIES).optional(),
  severity: z.enum(ERP_TICKET_SEVERITIES).nullable().optional(),
  resolutionNote: z.string().trim().max(2500).optional(),
})

const addCommentSchema = z.object({
  ticketId: z.string().min(1),
  message: z.string().trim().min(1, 'Comment cannot be empty').max(3000),
})

// ==============================================================================
// SERVER ACTIONS
// ==============================================================================

/**
 * 1. Submit a new Feature Request or Bug Report (All authenticated active users).
 */
export async function submitErpTicketAction(
  input: z.infer<typeof submitTicketSchema>
): Promise<SupportTicketActionResponse<ErpTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized: Please sign in to submit a ticket.', status: 401 }
    }

    const parsed = submitTicketSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid ticket submission payload.',
        status: 400,
      }
    }

    const data = parsed.data
    const isFeature = data.type === 'FEATURE_REQUEST'
    const approvalStatus = isFeature ? 'PENDING_APPROVAL' : 'NOT_REQUIRED'
    const submitterName = user.employee_name || user.email || 'Team Member'

    const admin = await createAdminClient()

    const { data: inserted, error } = await admin
      .from('erp_tickets')
      .insert({
        type: data.type,
        title: data.title,
        description: data.description,
        module_area: data.module_area,
        priority: data.priority,
        severity: isFeature ? null : (data.severity || 'MAJOR'),
        status: 'OPEN',
        approval_status: approvalStatus,
        submitted_by: user.id,
        submitter_name: submitterName,
        submitter_department: user.department || null,
        submitter_role: user.role,
        steps_to_reproduce: isFeature ? null : (data.steps_to_reproduce || null),
        expected_behavior: isFeature ? null : (data.expected_behavior || null),
        actual_behavior: isFeature ? null : (data.actual_behavior || null),
        attachment_urls: data.attachment_urls || [],
      })
      .select(ERP_TICKET_COLUMNS)
      .single()

    if (error || !inserted) {
      return {
        success: false,
        error: error?.message || 'Failed to create ticket.',
        status: 500,
      }
    }

    await logActivity(admin, {
      ticketId: inserted.id,
      actor: user,
      actionType: 'CREATED',
      summary: isFeature
        ? `Feature Request submitted by ${submitterName} (Pending Admin Approval).`
        : `Bug Report submitted by ${submitterName} (Ready for Development triage).`,
      metadata: {
        type: data.type,
        priority: data.priority,
        module_area: data.module_area,
      },
    })

    // Best-effort notifications
    const { adminIds, devHodIds } = await resolveAdminAndDevHodUserIds(admin)
    const recipients = [...adminIds, ...devHodIds].filter((id) => id !== user.id)
    const label = isFeature ? 'Feature Request' : 'Bug Report'
    await notifyUsersSafely(
      recipients,
      isFeature ? 'erp_ticket_feature_submitted' : 'erp_ticket_bug_submitted',
      `[${inserted.ticket_code}] New ${label}: "${inserted.title}" submitted by ${submitterName}.`,
      `erp-ticket-created-${inserted.id}`
    )

    safeRevalidate()
    return {
      success: true,
      data: {
        ...inserted,
        attachment_urls: Array.isArray(inserted.attachment_urls) ? inserted.attachment_urls : [],
      } as ErpTicket,
      status: 201,
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating ticket.', status: 500 }
  }
}

/**
 * 2. List ERP support tickets scoped strictly to the current user's authorization.
 */
export async function getErpTicketsAction(
  filters: ErpTicketFilters = {}
): Promise<SupportTicketActionResponse<ErpTicketListPayload>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    const viewer = buildViewerContext(user)
    const admin = await createAdminClient()

    let query = admin
      .from('erp_tickets')
      .select(ERP_TICKET_COLUMNS)
      .order('created_at', { ascending: false })

    // Strict backend visibility scoping:
    // Only Admin and Development HOD can read all tickets.
    // Everyone else (employees, HR, Content HOD, managers) only see submitted by or assigned to self.
    if (!viewer.canViewAll) {
      query = query.or(`submitted_by.eq.${user.id},assigned_to.eq.${user.id}`)
    }

    const { data: rows, error } = await query
    if (error) {
      return { success: false, error: error.message || 'Failed to load tickets.', status: 500 }
    }

    const allScoped = await enrichTickets(admin, rows || [])
    // Double-check authorization in memory as defense-in-depth
    const authorizedTickets = viewer.canViewAll
      ? allScoped
      : allScoped.filter((t) => t.submitted_by === user.id || t.assigned_to === user.id)

    const stats = computeStats(authorizedTickets)

    let filtered = authorizedTickets

    // Tab filtering
    switch (filters.tab) {
      case 'features':
        filtered = filtered.filter((t) => t.type === 'FEATURE_REQUEST')
        break
      case 'bugs':
        filtered = filtered.filter((t) => t.type === 'BUG_REPORT')
        break
      case 'my_submissions':
        filtered = filtered.filter((t) => t.submitted_by === user.id)
        break
      case 'assigned_to_me':
        filtered = filtered.filter((t) => t.assigned_to === user.id)
        break
      default:
        break
    }

    if (filters.type && filters.type !== 'ALL') {
      filtered = filtered.filter((t) => t.type === filters.type)
    }
    if (filters.approvalStatus && filters.approvalStatus !== 'ALL') {
      filtered = filtered.filter((t) => t.approval_status === filters.approvalStatus)
    }
    if (filters.status && filters.status !== 'ALL') {
      filtered = filtered.filter((t) => t.status === filters.status)
    }
    if (filters.priority && filters.priority !== 'ALL') {
      filtered = filtered.filter((t) => t.priority === filters.priority)
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase()
      filtered = filtered.filter(
        (t) =>
          t.ticket_code.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.submitter_name.toLowerCase().includes(q) ||
          t.module_area.toLowerCase().includes(q)
      )
    }

    return {
      success: true,
      data: { tickets: filtered, stats, viewer },
      status: 200,
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to fetch tickets.', status: 500 }
  }
}

/**
 * 3. Fetch full ticket details (metadata, comments, activity log, assignable devs if allowed).
 */
export async function getErpTicketDetailAction(
  ticketId: string
): Promise<SupportTicketActionResponse<ErpTicketDetail>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    if (!ticketId) {
      return { success: false, error: 'Ticket ID is required.', status: 400 }
    }

    const admin = await createAdminClient()
    const { data: ticketRow, error } = await admin
      .from('erp_tickets')
      .select(ERP_TICKET_COLUMNS)
      .eq('id', ticketId)
      .maybeSingle()

    if (error) {
      return { success: false, error: error.message || 'Failed to load ticket.', status: 500 }
    }
    if (!ticketRow) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    if (!canViewTicket(user, ticketRow)) {
      return {
        success: false,
        error: 'Unauthorized: You do not have permission to view this ticket.',
        status: 403,
      }
    }

    const [[enrichedTicket], commentsRes, activityRes, developers] = await Promise.all([
      enrichTickets(admin, [ticketRow]),
      admin
        .from('erp_ticket_comments')
        .select(ERP_TICKET_COMMENT_COLUMNS)
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true }),
      admin
        .from('erp_ticket_activity')
        .select(ERP_TICKET_ACTIVITY_COLUMNS)
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: false }),
      canTriageTickets(user) ? fetchActiveDevelopmentMembers(admin) : Promise.resolve([]),
    ])

    return {
      success: true,
      data: {
        ticket: enrichedTicket,
        comments: (commentsRes.data || []) as ErpTicketComment[],
        activity: (activityRes.data || []) as ErpTicketActivity[],
        developers,
      },
      status: 200,
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load ticket details.', status: 500 }
  }
}

/**
 * 4. Admin-only Feature Request Approval / Rejection gate.
 * Development HOD and regular users MUST receive a 403 authorization error.
 */
export async function reviewFeatureRequestAction(
  input: z.infer<typeof reviewFeatureSchema>
): Promise<SupportTicketActionResponse<ErpTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    if (!isAdminUser(user)) {
      return {
        success: false,
        error: 'Forbidden: Only Admin can approve or reject feature requests.',
        status: 403,
      }
    }

    const parsed = reviewFeatureSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid approval payload.',
        status: 400,
      }
    }

    const { ticketId, decision, note } = parsed.data
    const admin = await createAdminClient()

    const { data: existing, error: fetchErr } = await admin
      .from('erp_tickets')
      .select(ERP_TICKET_COLUMNS)
      .eq('id', ticketId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    if (existing.type !== 'FEATURE_REQUEST') {
      return {
        success: false,
        error: 'Approval gate only applies to Feature Requests. Bug Reports do not require Admin approval.',
        status: 400,
      }
    }

    const now = new Date().toISOString()
    const nextStatus =
      decision === 'REJECTED'
        ? 'REJECTED'
        : existing.status === 'REJECTED'
          ? 'OPEN'
          : existing.status

    const { data: updated, error: updateErr } = await admin
      .from('erp_tickets')
      .update({
        approval_status: decision,
        approved_by: user.id,
        approved_at: now,
        approval_note: note || null,
        status: nextStatus,
        updated_at: now,
      })
      .eq('id', ticketId)
      .select(ERP_TICKET_COLUMNS)
      .single()

    if (updateErr || !updated) {
      return {
        success: false,
        error: updateErr?.message || 'Failed to update approval status.',
        status: 500,
      }
    }

    const actorName = user.employee_name || user.email || 'Admin'
    await logActivity(admin, {
      ticketId,
      actor: user,
      actionType: decision === 'APPROVED' ? 'FEATURE_APPROVED' : 'FEATURE_REJECTED',
      summary:
        decision === 'APPROVED'
          ? `Feature Request approved by Admin (${actorName})${note ? `: ${note}` : '.'}`
          : `Feature Request rejected by Admin (${actorName})${note ? `: ${note}` : '.'}`,
      metadata: { decision, note: note || null },
    })

    // Notify submitter and Development HOD
    const { devHodIds } = await resolveAdminAndDevHodUserIds(admin)
    const recipients = [existing.submitted_by, ...devHodIds].filter((id) => id !== user.id)
    await notifyUsersSafely(
      recipients,
      decision === 'APPROVED' ? 'erp_ticket_feature_approved' : 'erp_ticket_feature_rejected',
      decision === 'APPROVED'
        ? `[${existing.ticket_code}] Feature Request "${existing.title}" has been APPROVED by Admin.`
        : `[${existing.ticket_code}] Feature Request "${existing.title}" was REJECTED by Admin${note ? ` (${note})` : ''}.`,
      `erp-ticket-review-${ticketId}-${decision}-${Date.now()}`
    )

    const [enriched] = await enrichTickets(admin, [updated])
    safeRevalidate()
    return { success: true, data: enriched, status: 200 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to review feature request.', status: 500 }
  }
}

/**
 * 5. Assign a Development department team member to a ticket.
 * Strictly blocked on FEATURE_REQUEST until approval_status === 'APPROVED'.
 */
export async function assignErpTicketDeveloperAction(
  input: z.infer<typeof assignDeveloperSchema>
): Promise<SupportTicketActionResponse<ErpTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    if (!canTriageTickets(user)) {
      return {
        success: false,
        error: 'Forbidden: Only Admin or Development HOD can assign developers.',
        status: 403,
      }
    }

    const parsed = assignDeveloperSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid assignment payload.',
        status: 400,
      }
    }

    const { ticketId, developerId } = parsed.data
    const admin = await createAdminClient()

    const { data: existing, error: fetchErr } = await admin
      .from('erp_tickets')
      .select(ERP_TICKET_COLUMNS)
      .eq('id', ticketId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    // Strict Work Lock: No one (including Development HOD) can assign a developer before Admin approves
    if (isFeatureRequestWorkLocked(existing)) {
      return {
        success: false,
        error:
          existing.approval_status === 'REJECTED'
            ? 'Blocked: This Feature Request was rejected by Admin and cannot be assigned.'
            : 'Blocked: Feature Request requires Admin approval before a developer can be assigned.',
        status: 403,
      }
    }

    let assigneeName: string | null = null
    if (developerId) {
      const devMembers = await fetchActiveDevelopmentMembers(admin)
      const matched = devMembers.find((d) => d.id === developerId)
      if (!matched) {
        return {
          success: false,
          error: 'Assignee must be an active member of the Development department.',
          status: 400,
        }
      }
      assigneeName = matched.name
    }

    const now = new Date().toISOString()
    const { data: updated, error: updateErr } = await admin
      .from('erp_tickets')
      .update({
        assigned_to: developerId,
        assigned_at: developerId ? now : null,
        updated_at: now,
      })
      .eq('id', ticketId)
      .select(ERP_TICKET_COLUMNS)
      .single()

    if (updateErr || !updated) {
      return {
        success: false,
        error: updateErr?.message || 'Failed to assign developer.',
        status: 500,
      }
    }

    await logActivity(admin, {
      ticketId,
      actor: user,
      actionType: 'ASSIGNED',
      summary: assigneeName
        ? `Assigned to ${assigneeName} (Development).`
        : 'Developer assignment cleared.',
      metadata: { developerId, assigneeName },
    })

    if (developerId && developerId !== user.id) {
      await notifyUsersSafely(
        [developerId],
        'erp_ticket_assigned',
        `[${existing.ticket_code}] You have been assigned to "${existing.title}".`
      )
    }

    const [enriched] = await enrichTickets(admin, [updated])
    safeRevalidate()
    return { success: true, data: enriched, status: 200 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to assign developer.', status: 500 }
  }
}

/**
 * 6. Update ticket work status, triage priority/severity, and resolution notes.
 * Allowed for Admin, Development HOD, or the assigned developer.
 * Strictly blocks moving a FEATURE_REQUEST to IN_PROGRESS / ON_HOLD / RESOLVED / CLOSED
 * unless approval_status === 'APPROVED'.
 */
export async function updateErpTicketStatusAction(
  input: z.infer<typeof updateStatusSchema>
): Promise<SupportTicketActionResponse<ErpTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    const parsed = updateStatusSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid status update payload.',
        status: 400,
      }
    }

    const { ticketId, status, priority, severity, resolutionNote } = parsed.data
    const admin = await createAdminClient()

    const { data: existing, error: fetchErr } = await admin
      .from('erp_tickets')
      .select(ERP_TICKET_COLUMNS)
      .eq('id', ticketId)
      .maybeSingle()

    if (fetchErr || !existing) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    const isTriager = canTriageTickets(user)
    const isAssignedDev = Boolean(existing.assigned_to && existing.assigned_to === user.id)

    if (!isTriager && !isAssignedDev) {
      return {
        success: false,
        error: 'Forbidden: You are not authorized to update workflow status on this ticket.',
        status: 403,
      }
    }

    // Strict Feature Request approval gate
    if (isFeatureRequestWorkLocked(existing) && WORK_LOCKED_STATUSES.has(status)) {
      return {
        success: false,
        error:
          existing.approval_status === 'REJECTED'
            ? 'Blocked: This Feature Request was rejected by Admin and cannot be worked on.'
            : 'Blocked: Feature Request cannot enter development until approved by Admin.',
        status: 403,
      }
    }

    const now = new Date().toISOString()
    const updates: Record<string, unknown> = {
      status,
      updated_at: now,
    }

    // Only Admin / Development HOD can adjust triage priority & severity
    if (isTriager) {
      if (priority) updates.priority = priority
      if (existing.type === 'BUG_REPORT' && severity !== undefined) {
        updates.severity = severity
      }
    }

    if (resolutionNote !== undefined) {
      updates.resolution_note = resolutionNote || null
    }

    if (status === 'RESOLVED') {
      updates.resolved_by = user.id
      updates.resolved_at = now
    }

    const { data: updated, error: updateErr } = await admin
      .from('erp_tickets')
      .update(updates)
      .eq('id', ticketId)
      .select(ERP_TICKET_COLUMNS)
      .single()

    if (updateErr || !updated) {
      return {
        success: false,
        error: updateErr?.message || 'Failed to update ticket status.',
        status: 500,
      }
    }

    const parts = [`Status changed from ${existing.status} to ${status}.`]
    if (isTriager && priority && priority !== existing.priority) {
      parts.push(`Priority set to ${priority}.`)
    }
    if (isTriager && existing.type === 'BUG_REPORT' && severity && severity !== existing.severity) {
      parts.push(`Severity set to ${severity}.`)
    }
    if (resolutionNote) {
      parts.push(`Resolution note: ${resolutionNote}`)
    }

    await logActivity(admin, {
      ticketId,
      actor: user,
      actionType: 'STATUS_CHANGED',
      summary: parts.join(' '),
      metadata: {
        fromStatus: existing.status,
        toStatus: status,
        priority: updates.priority || existing.priority,
        severity: updates.severity ?? existing.severity,
      },
    })

    if (status === 'RESOLVED' && existing.submitted_by !== user.id) {
      await notifyUsersSafely(
        [existing.submitted_by],
        'erp_ticket_resolved',
        `[${existing.ticket_code}] Your ticket "${existing.title}" has been marked RESOLVED${resolutionNote ? `: ${resolutionNote}` : '.'}`
      )
    }

    const [enriched] = await enrichTickets(admin, [updated])
    safeRevalidate()
    return { success: true, data: enriched, status: 200 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update ticket status.', status: 500 }
  }
}

/**
 * 7. Post a comment/reply on an accessible ticket.
 */
export async function addErpTicketCommentAction(
  input: z.infer<typeof addCommentSchema>
): Promise<SupportTicketActionResponse<ErpTicketComment>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    const parsed = addCommentSchema.safeParse(input)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Comment cannot be empty.',
        status: 400,
      }
    }

    const { ticketId, message } = parsed.data
    const admin = await createAdminClient()

    const { data: ticketRow } = await admin
      .from('erp_tickets')
      .select('id, submitted_by, assigned_to, ticket_code, title')
      .eq('id', ticketId)
      .maybeSingle()

    if (!ticketRow) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    if (!canViewTicket(user, ticketRow)) {
      return {
        success: false,
        error: 'Forbidden: You cannot comment on this ticket.',
        status: 403,
      }
    }

    const authorName = user.employee_name || user.email || 'Team Member'
    const { data: comment, error } = await admin
      .from('erp_ticket_comments')
      .insert({
        ticket_id: ticketId,
        author_id: user.id,
        author_name: authorName,
        author_role: user.role,
        message,
      })
      .select(ERP_TICKET_COMMENT_COLUMNS)
      .single()

    if (error || !comment) {
      return {
        success: false,
        error: error?.message || 'Failed to post comment.',
        status: 500,
      }
    }

    await logActivity(admin, {
      ticketId,
      actor: user,
      actionType: 'COMMENTED',
      summary: `${authorName} posted a reply.`,
    })

    safeRevalidate()
    return { success: true, data: comment as ErpTicketComment, status: 201 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to post comment.', status: 500 }
  }
}

/**
 * 8. Fetch active Development department employees for ticket assignment dropdown.
 */
export async function getDevelopmentTeamMembersAction(): Promise<
  SupportTicketActionResponse<ErpTicketDeveloperOption[]>
> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    if (!canTriageTickets(user)) {
      return {
        success: false,
        error: 'Forbidden: Only Admin or Development HOD can view the developer assignment list.',
        status: 403,
      }
    }

    const admin = await createAdminClient()
    const developers = await fetchActiveDevelopmentMembers(admin)
    return { success: true, data: developers, status: 200 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to load development team members.', status: 500 }
  }
}

/**
 * 9. Upload optional screenshot attachment to Supabase Storage.
 */
export async function uploadErpTicketAttachmentAction(
  formData: FormData
): Promise<SupportTicketActionResponse<{ url: string; fileName: string }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    const file = formData.get('file')
    if (!file || !(file instanceof File)) {
      return { success: false, error: 'No image file provided.', status: 400 }
    }

    const { validateUploadedFile, generateSafeStorageKey } = await import('@/lib/security/file-upload-guard')
    const validation = await validateUploadedFile(file, {
      profile: 'IMAGE_ONLY',
      maxSizeBytes: MAX_ATTACHMENT_BYTES,
      userId: user.id,
      employeeIdNumber: user.employee_id,
      employeeName: user.employee_name,
      context: 'support_ticket_screenshot',
    })
    if (!validation.valid) {
      return { success: false, error: validation.error, status: 400 }
    }

    const filePath = generateSafeStorageKey(user.id, validation.extension)
    const buffer = validation.buffer

    const admin = await createAdminClient()
    const { error: uploadError } = await admin.storage
      .from(TICKET_BUCKET)
      .upload(filePath, buffer, {
        contentType: validation.contentType,
        upsert: false,
      })

    if (uploadError) {
      return {
        success: false,
        error: uploadError.message || 'Failed to upload screenshot.',
        status: 500,
      }
    }

    const { data: publicUrlData } = admin.storage.from(TICKET_BUCKET).getPublicUrl(filePath)
    return {
      success: true,
      data: {
        url: publicUrlData.publicUrl,
        fileName: validation.sanitizedName,
      },
      status: 201,
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to upload screenshot.', status: 500 }
  }
}

/**
 * 10. Delete an ERP support ticket.
 * Allowed for Admin (any ticket) or the original submitter (own ticket).
 * Comments & activity cascade automatically via FK ON DELETE CASCADE.
 */
export async function deleteErpTicketAction(
  ticketId: string
): Promise<SupportTicketActionResponse<{ deletedId: string }>> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized', status: 401 }
    }

    if (!ticketId) {
      return { success: false, error: 'Ticket ID is required.', status: 400 }
    }

    const admin = await createAdminClient()
    const { data: existing, error: fetchErr } = await admin
      .from('erp_tickets')
      .select('id, submitted_by, ticket_code')
      .eq('id', ticketId)
      .maybeSingle()

    if (fetchErr) {
      return { success: false, error: fetchErr.message || 'Failed to load ticket.', status: 500 }
    }
    if (!existing) {
      return { success: false, error: 'Ticket not found.', status: 404 }
    }

    const isOwner = existing.submitted_by === user.id
    if (!isAdminUser(user) && !isOwner) {
      return {
        success: false,
        error: 'Forbidden: Only Admin or the ticket submitter can delete this ticket.',
        status: 403,
      }
    }

    const { error: deleteErr } = await admin
      .from('erp_tickets')
      .delete()
      .eq('id', ticketId)

    if (deleteErr) {
      return {
        success: false,
        error: deleteErr.message || 'Failed to delete ticket.',
        status: 500,
      }
    }

    safeRevalidate()
    return { success: true, data: { deletedId: ticketId }, status: 200 }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete ticket.', status: 500 }
  }
}
