'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { assertProjectNotFrozen } from '@/lib/actions/projects'
import { revalidatePath } from 'next/cache'
import crypto from 'crypto'
import type {
  ProjectTicket,
  ProjectTicketComment,
  ProjectTicketAttachment,
  ProjectTicketHistory,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketDashboardStats,
  TicketFilters,
  TicketUserProfile,
  TicketActionResponse,
} from '@/types/tickets'
import { attachProfilePhotos } from '@/lib/utils/profile-photos'
import {
  readTicketsStore,
  writeTicketsStore,
  readTicketNotificationsStore,
  writeTicketNotification,
  type TicketsStoreData,
  type TicketNotificationRecord,
} from '@/lib/utils/tickets-store'

export type { TicketsStoreData, TicketNotificationRecord }

// ---------------------------------------------------------------------------
// Security & Project Access Helpers
// ---------------------------------------------------------------------------
async function checkUserProjectMembership(
  admin: any,
  projectId: string,
  userId: string,
  userRole?: string,
  isHod?: boolean
): Promise<{ hasAccess: boolean; isPM: boolean; isMember: boolean }> {
  if (userRole === 'Admin' || isHod) {
    return { hasAccess: true, isPM: true, isMember: true }
  }

  const { data: proj } = await admin
    .from('projects')
    .select('project_manager_id')
    .eq('id', projectId)
    .single()

  const isPM = proj?.project_manager_id === userId

  const { data: member } = await admin
    .from('project_members')
    .select('id')
    .eq('project_id', projectId)
    .eq('user_id', userId)
    .maybeSingle()

  const isMember = Boolean(member)
  return { hasAccess: isPM || isMember, isPM, isMember }
}

// ---------------------------------------------------------------------------
// 1. Get Project Team Members for Ticket Assignment (STRICTLY PROJECT TEAM ONLY)
// ---------------------------------------------------------------------------
export async function getProjectTeamMembersForTicketAction(
  projectId: string
): Promise<TicketActionResponse<TicketUserProfile[]>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    // 1. Fetch project to get project_manager_id
    const { data: proj, error: projErr } = await admin
      .from('projects')
      .select('id, name, project_manager_id')
      .eq('id', projectId)
      .single()

    if (projErr || !proj) {
      return { success: false, error: 'Project not found' }
    }

    // 2. Fetch project members
    const { data: members, error: memErr } = await admin
      .from('project_members')
      .select('user_id, role')
      .eq('project_id', projectId)

    if (memErr) {
      return { success: false, error: 'Failed to fetch project members' }
    }

    const teamUserIds = new Set<string>()
    if (proj.project_manager_id) {
      teamUserIds.add(proj.project_manager_id)
    }
    ; (members || []).forEach((m: any) => {
      if (m.user_id) teamUserIds.add(m.user_id)
    })

    if (teamUserIds.size === 0) {
      return { success: true, data: [] }
    }

    // 3. Fetch user profiles strictly for these team members
    const { data: profiles, error: profErr } = await admin
      .from('profiles')
      .select('id, first_name, last_name, employee_id, designation, department, role')
      .in('id', Array.from(teamUserIds))

    if (profErr) {
      console.error('[Tickets] getProjectTeamMembers profiles error:', profErr)
      return { success: false, error: 'Failed to fetch team member profiles' }
    }

    // 4. Also fetch onboarding employment status to ensure active only
    const empIds = (profiles || []).map((p: any) => p.employee_id).filter(Boolean)
    let activeEmpMap = new Map<string, { designation?: string; department?: string }>()
    if (empIds.length > 0) {
      const { data: emps } = await admin
        .from('employee_onboarding')
        .select('employee_id_number, designation, department, employment_status')
        .in('employee_id_number', empIds)

        ; (emps || []).forEach((e: any) => {
          const st = (e.employment_status || '').toLowerCase()
          if (st !== 'inactive' && st !== 'terminated') {
            activeEmpMap.set(e.employee_id_number, {
              designation: e.designation,
              department: e.department,
            })
          }
        })
    }

    const validProfiles: TicketUserProfile[] = (profiles || [])
      .filter((p: any) => {
        // If employee is in onboarding, check if inactive
        if (p.employee_id && empIds.length > 0 && activeEmpMap.size > 0) {
          if (!activeEmpMap.has(p.employee_id)) {
            return false
          }
        }
        return true
      })
      .map((p: any) => {
        const extra = p.employee_id ? activeEmpMap.get(p.employee_id) : undefined
        const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || (p.role === 'Admin' ? 'Admin' : 'Employee')
        const roleLabel = p.id === proj.project_manager_id ? 'Project Manager' : (p.role || 'Member')
        return {
          id: p.id,
          name: fullName,
          first_name: p.first_name,
          last_name: p.last_name,
          employee_id: p.employee_id,
          role: roleLabel,
          designation: extra?.designation || p.designation || null,
          department: extra?.department || p.department || null,
        }
      })

    // Attach profile photos from employee_onboarding
    await attachProfilePhotos(admin, validProfiles)

    return { success: true, data: validProfiles }
  } catch (err: any) {
    console.error('[Tickets] getProjectTeamMembersForTicketAction error:', err)
    return { success: false, error: err.message || 'Failed to fetch team members' }
  }
}

// ---------------------------------------------------------------------------
// 2. Create Ticket Action
// ---------------------------------------------------------------------------
export async function createTicketAction(formData: FormData): Promise<TicketActionResponse<ProjectTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const projectId = formData.get('project_id') as string
    const title = (formData.get('title') as string)?.trim()
    const description = (formData.get('description') as string)?.trim()
    const assignedTo = formData.get('assigned_to') as string
    const priority = (formData.get('priority') as TicketPriority) || 'MEDIUM'
    const category = (formData.get('category') as TicketCategory) || 'General Request'
    const attachmentFile = formData.get('attachment') as File | null

    if (!projectId) return { success: false, error: 'Project ID is required' }
    if (!title) return { success: false, error: 'Ticket title is required' }
    if (!description) return { success: false, error: 'Ticket description is required' }
    if (!assignedTo) return { success: false, error: 'Assigned employee is required' }

    const { validateUploadedFile, generateSafeStorageKey, getSafeSignedUrlOptions } = await import('@/lib/security/file-upload-guard')
    let validatedAttachment: Awaited<ReturnType<typeof validateUploadedFile>> | null = null
    if (attachmentFile && attachmentFile.size > 0) {
      validatedAttachment = await validateUploadedFile(attachmentFile, {
        profile: 'DOCUMENT',
        maxSizeBytes: 5 * 1024 * 1024,
        userId: user.id,
        employeeIdNumber: user.employee_id,
        employeeName: user.employee_name,
        context: `ticket_create:${projectId}`,
      })
      if (!validatedAttachment.valid) {
        return { success: false, error: validatedAttachment.error }
      }
    }

    const admin = await createAdminClient()

    // 1. Authorize creator has project access
    const { hasAccess } = await checkUserProjectMembership(admin, projectId, user.id, user.role, user.is_hod)
    if (!hasAccess) {
      return { success: false, error: 'You are not authorized to raise tickets in this project.' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    // 2. CRITICAL SERVER VALIDATION: Assignee must be in project team
    const { data: teamCheck } = await getProjectTeamMembersForTicketAction(projectId)
    const allowedMemberIds = (teamCheck || []).map((m) => m.id)
    if (!allowedMemberIds.includes(assignedTo)) {
      return {
        success: false,
        error: 'The assigned employee must be an active member of this project team.',
      }
    }

    // Fetch Project metadata (name, code)
    const { data: projMeta } = await admin
      .from('projects')
      .select('id, name, project_id_display')
      .eq('id', projectId)
      .single()

    const projectName = projMeta?.name || 'Project'
    const projectCode = projMeta?.project_id_display || ''

    // Helper: Next ticket number from DB or store
    let ticketNumber = ''
    let isDbCreated = false
    let createdTicket: ProjectTicket | null = null

    // Try Supabase Insert
    try {
      const { data: inserted, error: insertErr } = await admin
        .from('project_tickets')
        .insert({
          project_id: projectId,
          title,
          description,
          raised_by: user.id,
          assigned_to: assignedTo,
          priority,
          category,
          status: 'OPEN',
        })
        .select()
        .single()

      if (!insertErr && inserted) {
        isDbCreated = true
        createdTicket = inserted as ProjectTicket
        ticketNumber = inserted.ticket_number
      }
    } catch {
      // Fallback
    }

    // Fallback if table not present in DB
    if (!isDbCreated) {
      const store = readTicketsStore()
      store.lastSeq += 1
      ticketNumber = `TKT-${String(store.lastSeq).padStart(4, '0')}`
      const newTicketId = crypto.randomUUID()
      const now = new Date().toISOString()

      createdTicket = {
        id: newTicketId,
        ticket_number: ticketNumber,
        project_id: projectId,
        project_name: projectName,
        project_code: projectCode,
        title,
        description,
        raised_by: user.id,
        assigned_to: assignedTo,
        priority,
        category,
        status: 'OPEN',
        created_at: now,
        updated_at: now,
      }

      store.tickets.unshift(createdTicket)
      writeTicketsStore(store)
    }

    if (!createdTicket) {
      return { success: false, error: 'Failed to create ticket record.' }
    }

    const ticketId = createdTicket.id

    // 3. Handle Initial Attachment Upload if present
    if (validatedAttachment && validatedAttachment.valid) {
      const storagePath = generateSafeStorageKey(
        `projects/${projectId}/tickets/${ticketId}`,
        validatedAttachment.extension
      )
      const fileBuffer = validatedAttachment.buffer

      const { error: uploadErr } = await admin.storage
        .from('project-files')
        .upload(storagePath, fileBuffer, {
          contentType: validatedAttachment.contentType,
          upsert: false,
        })

      if (!uploadErr) {
        const attId = crypto.randomUUID()
        const now = new Date().toISOString()

        // DB Insert
        let attSaved = false
        try {
          const { error: insAttErr } = await admin.from('project_ticket_attachments').insert({
            id: attId,
            ticket_id: ticketId,
            uploaded_by: user.id,
            file_name: validatedAttachment.sanitizedName,
            file_path: storagePath,
            file_type: validatedAttachment.contentType,
            file_size: validatedAttachment.byteLength,
          })
          if (!insAttErr) attSaved = true
        } catch { }

        if (!attSaved) {
          // Store fallback
          const store = readTicketsStore()
          store.attachments.push({
            id: attId,
            ticket_id: ticketId,
            uploaded_by: user.id,
            file_name: validatedAttachment.sanitizedName,
            file_path: storagePath,
            file_type: validatedAttachment.contentType,
            file_size: validatedAttachment.byteLength,
            created_at: now,
          })
          writeTicketsStore(store)
        }
      }
    }

    // 4. Record History
    const historyEntry: ProjectTicketHistory = {
      id: crypto.randomUUID(),
      ticket_id: ticketId,
      action: 'CREATED',
      new_value: 'OPEN',
      changed_by: user.id,
      remarks: 'Ticket raised',
      created_at: new Date().toISOString(),
    }

    let histSaved = false
    try {
      const { error: insHistErr } = await admin.from('project_ticket_history').insert(historyEntry)
      if (!insHistErr) histSaved = true
    } catch { }

    if (!histSaved) {
      const store = readTicketsStore()
      store.history.push(historyEntry)
      writeTicketsStore(store)
    }

    // 5. Send Notification to Assigned Employee
    const creatorName = user.employee_name || 'Team Member'
    const notifPayload: TicketNotificationRecord = {
      id: crypto.randomUUID(),
      user_id: assignedTo,
      title: `New Ticket: ${ticketNumber}`,
      message: `${creatorName} assigned you a ticket: "${title}"`,
      link: `/my-tickets?ticket=${ticketId}`,
      ticket_id: ticketId,
      project_id: projectId,
      sender_id: user.id,
      sender_name: creatorName,
      type: 'ticket',
      is_read: false,
      created_at: new Date().toISOString(),
    }

    // DB notification insert attempt
    try {
      await admin.from('notifications').insert({
        user_id: assignedTo,
        title: notifPayload.title,
        message: notifPayload.message,
        link: notifPayload.link,
        type: 'ticket',
        is_read: false,
        metadata: { ticket_id: ticketId, project_id: projectId },
      })
    } catch {
      // Ignore if table missing
    }
    // Always persist to ticket notif store for infallible UI delivery
    writeTicketNotification(notifPayload)

    try {
      revalidatePath(`/projects/${projectId}`)
      revalidatePath('/my-tickets')
    } catch { }

    return { success: true, data: createdTicket }
  } catch (err: any) {
    console.error('[Tickets] createTicketAction error:', err)
    return { success: false, error: err.message || 'Failed to raise ticket' }
  }
}

// ---------------------------------------------------------------------------
// 3. Get Project Tickets Action (with KPI Stats & Filters)
// ---------------------------------------------------------------------------
export async function getProjectTicketsAction(
  projectId: string,
  filters?: TicketFilters
): Promise<TicketActionResponse<{ tickets: ProjectTicket[]; stats: TicketDashboardStats }>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    let ticketsList: ProjectTicket[] = []

    // 1. Try DB Query
    try {
      const { data, error } = await admin
        .from('project_tickets')
        .select(`
          *,
          requester:profiles!project_tickets_raised_by_fkey(id, first_name, last_name, employee_id, designation, department),
          assignee:profiles!project_tickets_assigned_to_fkey(id, first_name, last_name, employee_id, designation, department)
        `)
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })

      if (!error && data) {
        ticketsList = data.map((t: any) => ({
          ...t,
          requester_profile: t.requester
            ? {
              id: t.requester.id,
              name: `${t.requester.first_name || ''} ${t.requester.last_name || ''}`.trim() || 'Employee',
              first_name: t.requester.first_name,
              last_name: t.requester.last_name,
              employee_id: t.requester.employee_id,
              profile_photo: t.requester.profile_photo,
              designation: t.requester.designation,
              department: t.requester.department,
            }
            : undefined,
          assignee_profile: t.assignee
            ? {
              id: t.assignee.id,
              name: `${t.assignee.first_name || ''} ${t.assignee.last_name || ''}`.trim() || 'Employee',
              first_name: t.assignee.first_name,
              last_name: t.assignee.last_name,
              employee_id: t.assignee.employee_id,
              profile_photo: t.assignee.profile_photo,
              designation: t.assignee.designation,
              department: t.assignee.department,
            }
            : undefined,
        }))
      }
    } catch {
      // Fallback
    }

    // Fallback if DB empty or unmigrated
    if (ticketsList.length === 0) {
      const store = readTicketsStore()
      ticketsList = store.tickets.filter((t) => t.project_id === projectId)

      // Hydrate profiles from DB for store items
      const userIds = new Set<string>()
      ticketsList.forEach((t) => {
        if (t.raised_by) userIds.add(t.raised_by)
        if (t.assigned_to) userIds.add(t.assigned_to)
      })

      if (userIds.size > 0) {
        const { data: profs } = await admin
          .from('profiles')
          .select('id, first_name, last_name, employee_id, designation, department')
          .in('id', Array.from(userIds))

        const profMap = new Map<string, TicketUserProfile>()
          ; (profs || []).forEach((p: any) => {
            profMap.set(p.id, {
              id: p.id,
              name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee',
              first_name: p.first_name,
              last_name: p.last_name,
              employee_id: p.employee_id,
              designation: p.designation,
              department: p.department,
            })
          })

        ticketsList = ticketsList.map((t) => ({
          ...t,
          requester_profile: profMap.get(t.raised_by) || t.requester_profile,
          assignee_profile: profMap.get(t.assigned_to) || t.assignee_profile,
        }))
      }
    }

    // Attach signed photos
    const allProfilesToPhoto: any[] = []
    ticketsList.forEach((t) => {
      if (t.requester_profile) allProfilesToPhoto.push(t.requester_profile)
      if (t.assignee_profile) allProfilesToPhoto.push(t.assignee_profile)
    })
    if (allProfilesToPhoto.length > 0) {
      await attachProfilePhotos(admin, allProfilesToPhoto)
    }

    // Compute Summary Stats before filters
    const stats: TicketDashboardStats = {
      total: ticketsList.length,
      open: ticketsList.filter((t) => t.status === 'OPEN').length,
      in_progress: ticketsList.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'ACKNOWLEDGED').length,
      on_hold: ticketsList.filter((t) => t.status === 'ON_HOLD').length,
      resolved: ticketsList.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length,
      urgent: ticketsList.filter((t) => t.priority === 'URGENT').length,
    }

    // Apply Client Filters
    let filtered = [...ticketsList]

    if (filters?.status && filters.status !== 'ALL') {
      filtered = filtered.filter((t) => t.status.toUpperCase() === filters.status?.toUpperCase())
    }

    if (filters?.priority && filters.priority !== 'ALL') {
      filtered = filtered.filter((t) => t.priority.toUpperCase() === filters.priority?.toUpperCase())
    }

    if (filters?.category && filters.category !== 'ALL') {
      filtered = filtered.filter((t) => t.category === filters.category)
    }

    if (filters?.assigned_to && filters.assigned_to !== 'ALL') {
      filtered = filtered.filter((t) => t.assigned_to === filters.assigned_to)
    }

    if (filters?.raised_by && filters.raised_by !== 'ALL') {
      filtered = filtered.filter((t) => t.raised_by === filters.raised_by)
    }

    if (filters?.search) {
      const q = filters.search.toLowerCase()
      filtered = filtered.filter(
        (t) =>
          t.ticket_number.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          (t.requester_profile?.name || '').toLowerCase().includes(q) ||
          (t.assignee_profile?.name || '').toLowerCase().includes(q)
      )
    }

    // Sort
    if (filters?.sort === 'oldest') {
      filtered.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    } else {
      filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }

    return { success: true, data: { tickets: filtered, stats } }
  } catch (err: any) {
    console.error('[Tickets] getProjectTicketsAction error:', err)
    return { success: false, error: err.message || 'Failed to fetch tickets' }
  }
}

// ---------------------------------------------------------------------------
// 4. Get Ticket Details by ID (Full Data, Conversation, History, Attachments)
// ---------------------------------------------------------------------------
export async function getProjectTicketByIdAction(
  ticketId: string
): Promise<TicketActionResponse<ProjectTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    let ticket: ProjectTicket | null = null

    // Try DB
    try {
      const { data, error } = await admin
        .from('project_tickets')
        .select(`
          *,
          project:projects(id, name, project_id_display, project_manager_id),
          requester:profiles!project_tickets_raised_by_fkey(id, first_name, last_name, employee_id, designation, department, role),
          assignee:profiles!project_tickets_assigned_to_fkey(id, first_name, last_name, employee_id, designation, department, role)
        `)
        .eq('id', ticketId)
        .single()

      if (!error && data) {
        ticket = {
          ...data,
          project_name: data.project?.name,
          project_code: data.project?.project_id_display,
          requester_profile: data.requester
            ? {
              id: data.requester.id,
              name: `${data.requester.first_name || ''} ${data.requester.last_name || ''}`.trim() || 'Employee',
              first_name: data.requester.first_name,
              last_name: data.requester.last_name,
              employee_id: data.requester.employee_id,
              designation: data.requester.designation,
              department: data.requester.department,
              role: data.requester.role,
            }
            : undefined,
          assignee_profile: data.assignee
            ? {
              id: data.assignee.id,
              name: `${data.assignee.first_name || ''} ${data.assignee.last_name || ''}`.trim() || 'Employee',
              first_name: data.assignee.first_name,
              last_name: data.assignee.last_name,
              employee_id: data.assignee.employee_id,
              designation: data.assignee.designation,
              department: data.assignee.department,
              role: data.assignee.role,
            }
            : undefined,
        }
      }
    } catch {
      // Fallback
    }

    // Fallback store
    if (!ticket) {
      const store = readTicketsStore()
      ticket = store.tickets.find((t) => t.id === ticketId) || null
    }

    if (!ticket) {
      return { success: false, error: 'Ticket not found.' }
    }

    // Hydrate requester & assignee profiles if missing
    if (!ticket.requester_profile || !ticket.assignee_profile) {
      const profUserIds = [ticket.raised_by, ticket.assigned_to].filter(Boolean)
      if (profUserIds.length > 0) {
        const { data: profs } = await admin
          .from('profiles')
          .select('id, first_name, last_name, employee_id, designation, department, role')
          .in('id', profUserIds)

        const profMap = new Map<string, TicketUserProfile>()
          ; (profs || []).forEach((p: any) => {
            profMap.set(p.id, {
              id: p.id,
              name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || (p.role === 'Admin' ? 'Admin' : 'Employee'),
              first_name: p.first_name,
              last_name: p.last_name,
              employee_id: p.employee_id,
              designation: p.designation,
              department: p.department,
              role: p.role,
            })
          })

        if (!ticket.requester_profile && ticket.raised_by) {
          ticket.requester_profile = profMap.get(ticket.raised_by)
        }
        if (!ticket.assignee_profile && ticket.assigned_to) {
          ticket.assignee_profile = profMap.get(ticket.assigned_to)
        }
      }
    }

    // Hydrate Project Manager
    if (ticket.project_id) {
      const { data: proj } = await admin
        .from('projects')
        .select(`
          project_manager:profiles!projects_project_manager_id_fkey(id, first_name, last_name, employee_id, designation, department, role)
        `)
        .eq('id', ticket.project_id)
        .single()

      if (proj?.project_manager) {
        const pm = proj.project_manager as any
        ticket.project_manager_profile = {
          id: pm.id,
          name: `${pm.first_name || ''} ${pm.last_name || ''}`.trim() || 'Project Manager',
          first_name: pm.first_name,
          last_name: pm.last_name,
          employee_id: pm.employee_id,
          designation: pm.designation,
          department: pm.department,
          role: 'Project Manager',
        }
      }
    }

    const profilesToAttach: any[] = [
      ticket.requester_profile,
      ticket.assignee_profile,
      ticket.project_manager_profile,
    ].filter(Boolean)
    if (profilesToAttach.length > 0) {
      await attachProfilePhotos(admin, profilesToAttach)
    }

    // Fetch Attachments
    let attachments: ProjectTicketAttachment[] = []
    try {
      const { data: atts, error: attErr } = await admin
        .from('project_ticket_attachments')
        .select(`
          *,
          uploader:profiles!project_ticket_attachments_uploaded_by_fkey(id, first_name, last_name, role)
        `)
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })

      if (!attErr && atts) {
        attachments = atts.map((a: any) => ({
          ...a,
          uploader_profile: a.uploader
            ? {
              id: a.uploader.id,
              name: `${a.uploader.first_name || ''} ${a.uploader.last_name || ''}`.trim() || 'User',
              profile_photo: a.uploader.profile_photo,
              role: a.uploader.role,
            }
            : undefined,
        }))
      }
    } catch {
      // Fallback
    }

    if (attachments.length === 0) {
      const store = readTicketsStore()
      attachments = store.attachments.filter((a) => a.ticket_id === ticketId)
    }

    // Fetch signed download URLs for attachments in batch or parallel
    if (attachments.length > 0) {
      try {
        const filePaths = attachments.map(a => a.file_path).filter(Boolean)
        if (filePaths.length > 0) {
          const { data: signedUrls, error: signedErr } = await admin.storage
            .from('project-files')
            .createSignedUrls(filePaths, 600)

          if (!signedErr && signedUrls && Array.isArray(signedUrls)) {
            const urlMap = new Map(signedUrls.map((s: any) => [s.path, s.signedUrl]))
            for (const att of attachments) {
              att.download_url = urlMap.get(att.file_path) || null
            }
          } else {
            // Parallel fallback if createSignedUrls batch is unsupported
            await Promise.allSettled(
              attachments.map(async (att) => {
                if (att.file_path) {
                  const { data: signed } = await admin.storage
                    .from('project-files')
                    .createSignedUrl(att.file_path, 600)
                  if (signed) {
                    att.download_url = signed.signedUrl
                  }
                }
              })
            )
          }
        }
      } catch { }
    }
    ticket.attachments = attachments

    // Fetch Comments
    let comments: ProjectTicketComment[] = []
    try {
      const { data: comms, error: commErr } = await admin
        .from('project_ticket_comments')
        .select(`
          *,
          sender:profiles!project_ticket_comments_sender_id_fkey(id, first_name, last_name, role, designation)
        `)
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })

      if (!commErr && comms) {
        comments = comms.map((c: any) => ({
          ...c,
          sender_profile: c.sender
            ? {
              id: c.sender.id,
              name: `${c.sender.first_name || ''} ${c.sender.last_name || ''}`.trim() || 'User',
              role: c.sender.role,
              designation: c.sender.designation,
            }
            : undefined,
          attachments: attachments.filter((a) => a.comment_id === c.id),
        }))
      }
    } catch {
      // Fallback
    }

    if (comments.length === 0) {
      const store = readTicketsStore()
      const rawComments = store.comments.filter((c) => c.ticket_id === ticketId)
      // Hydrate senders
      const senderIds = Array.from(new Set(rawComments.map((c) => c.sender_id)))
      let sendersList: any[] = []
      if (senderIds.length > 0) {
        const { data: senders } = await admin
          .from('profiles')
          .select('id, first_name, last_name, employee_id, role, designation')
          .in('id', senderIds)
        sendersList = senders || []
        await attachProfilePhotos(admin, sendersList)
      }

      const sMap = new Map<string, TicketUserProfile>()
      sendersList.forEach((s: any) => {
        sMap.set(s.id, {
          id: s.id,
          name: `${s.first_name || ''} ${s.last_name || ''}`.trim() || 'User',
          role: s.role,
          designation: s.designation,
          profile_photo: s.profile_photo || null,
        })
      })

      comments = rawComments.map((c) => ({
        ...c,
        sender_profile: sMap.get(c.sender_id) || c.sender_profile,
        attachments: attachments.filter((a) => a.comment_id === c.id),
      }))
    }
    ticket.comments = comments
    ticket.comments_count = comments.length

    // Fetch History
    let history: ProjectTicketHistory[] = []
    try {
      const { data: hist, error: histErr } = await admin
        .from('project_ticket_history')
        .select(`
          *,
          changer:profiles!project_ticket_history_changed_by_fkey(id, first_name, last_name)
        `)
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })

      if (!histErr && hist) {
        history = hist.map((h: any) => ({
          ...h,
          changer_profile: h.changer
            ? {
              id: h.changer.id,
              name: `${h.changer.first_name || ''} ${h.changer.last_name || ''}`.trim() || 'User',
            }
            : undefined,
        }))
      }
    } catch {
      // Fallback
    }

    if (history.length === 0) {
      const store = readTicketsStore()
      history = store.history.filter((h) => h.ticket_id === ticketId)
    }
    ticket.history = history

    return { success: true, data: ticket }
  } catch (err: any) {
    console.error('[Tickets] getProjectTicketByIdAction error:', err)
    return { success: false, error: err.message || 'Failed to fetch ticket details' }
  }
}

// ---------------------------------------------------------------------------
// 5. Update Ticket Status Workflow (with Role-Based Permissions)
// ---------------------------------------------------------------------------
export async function updateTicketStatusAction(
  ticketId: string,
  newStatus: TicketStatus,
  remarks?: string
): Promise<TicketActionResponse<ProjectTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()
    const { data: ticketRes } = await getProjectTicketByIdAction(ticketId)
    const ticket = ticketRes

    if (!ticket) return { success: false, error: 'Ticket not found' }

    const oldStatus = ticket.status
    if (oldStatus === newStatus) {
      return { success: true, data: ticket }
    }

    const isRequester = ticket.raised_by === user.id
    const isAssignee = ticket.assigned_to === user.id
    const isPM = ticket.project_manager_profile?.id === user.id
    const isAdmin = user.role === 'Admin' || user.is_hod

    // Status Workflow Authorization Check
    let isAllowed = false

    if (isAdmin || isPM) {
      // Admin / PM can transition freely
      isAllowed = true
    } else if (isRequester) {
      // Requester can confirm resolution (RESOLVED -> CLOSED) or Reopen (RESOLVED -> OPEN)
      if (oldStatus === 'RESOLVED' && (newStatus === 'CLOSED' || newStatus === 'OPEN')) {
        isAllowed = true
      }
      // Requester can also close open tickets they created if no longer relevant
      if (oldStatus === 'OPEN' && newStatus === 'CLOSED') {
        isAllowed = true
      }
    } else if (isAssignee) {
      // Assignee transitions:
      // OPEN -> ACKNOWLEDGED
      // ACKNOWLEDGED -> IN_PROGRESS
      // IN_PROGRESS -> ON_HOLD or RESOLVED
      // ON_HOLD -> IN_PROGRESS
      if (
        (oldStatus === 'OPEN' && (newStatus === 'ACKNOWLEDGED' || newStatus === 'IN_PROGRESS')) ||
        (oldStatus === 'ACKNOWLEDGED' && (newStatus === 'IN_PROGRESS' || newStatus === 'RESOLVED')) ||
        (oldStatus === 'IN_PROGRESS' && (newStatus === 'ON_HOLD' || newStatus === 'RESOLVED')) ||
        (oldStatus === 'ON_HOLD' && newStatus === 'IN_PROGRESS')
      ) {
        isAllowed = true
      }
    }

    if (!isAllowed) {
      return {
        success: false,
        error: `You do not have permission to change ticket status from ${oldStatus} to ${newStatus}.`,
      }
    }

    const now = new Date().toISOString()
    const updatePayload: any = {
      status: newStatus,
      updated_at: now,
    }

    if (newStatus === 'RESOLVED') {
      updatePayload.resolved_at = now
    } else if (newStatus === 'CLOSED') {
      updatePayload.closed_at = now
    } else if (newStatus === 'OPEN' && oldStatus === 'RESOLVED') {
      updatePayload.resolved_at = null
    }

    // Try DB Update
    try {
      await admin.from('project_tickets').update(updatePayload).eq('id', ticketId)
    } catch { }

    // Update Fallback Store
    const store = readTicketsStore()
    const storeIdx = store.tickets.findIndex((t) => t.id === ticketId)
    if (storeIdx !== -1) {
      store.tickets[storeIdx] = {
        ...store.tickets[storeIdx],
        ...updatePayload,
      }
      writeTicketsStore(store)
    }

    // Record History
    const historyEntry: ProjectTicketHistory = {
      id: crypto.randomUUID(),
      ticket_id: ticketId,
      action: 'STATUS_CHANGED',
      old_value: oldStatus,
      new_value: newStatus,
      changed_by: user.id,
      remarks: remarks || `Status transitioned to ${newStatus}`,
      created_at: now,
    }

    let histSaved = false
    try {
      const { error: histErr } = await admin.from('project_ticket_history').insert(historyEntry)
      if (!histErr) histSaved = true
    } catch { }

    if (!histSaved) {
      const s = readTicketsStore()
      s.history.push(historyEntry)
      writeTicketsStore(s)
    }

    // Determine Notification Recipient:
    // If Assignee updated status -> notify Requester
    // If Requester updated status -> notify Assignee
    // If Admin/PM updated status -> notify both
    const notifyUserIds = new Set<string>()
    if (isAssignee) {
      notifyUserIds.add(ticket.raised_by)
    } else if (isRequester) {
      notifyUserIds.add(ticket.assigned_to)
    } else {
      notifyUserIds.add(ticket.raised_by)
      notifyUserIds.add(ticket.assigned_to)
    }
    notifyUserIds.delete(user.id) // Do not self-notify

    const changerName = user.employee_name || 'Team Member'
    const notifsToInsert = Array.from(notifyUserIds).map(recipientId => {
      const notif: TicketNotificationRecord = {
        id: crypto.randomUUID(),
        user_id: recipientId,
        title: `Ticket ${ticket.ticket_number} Updated`,
        message: `${changerName} changed status to ${newStatus}${remarks ? `: "${remarks}"` : ''}`,
        link: `/my-tickets?ticket=${ticketId}`,
        ticket_id: ticketId,
        project_id: ticket.project_id,
        sender_id: user.id,
        sender_name: changerName,
        type: 'ticket',
        is_read: false,
        created_at: now,
      }
      writeTicketNotification(notif)
      return {
        user_id: recipientId,
        title: notif.title,
        message: notif.message,
        link: notif.link,
        type: 'ticket',
        is_read: false,
        metadata: { ticket_id: ticketId, project_id: ticket.project_id },
      }
    })

    if (notifsToInsert.length > 0) {
      try {
        await admin.from('notifications').insert(notifsToInsert)
      } catch { }
    }

    try {
      revalidatePath(`/projects/${ticket.project_id}`)
      revalidatePath('/my-tickets')
    } catch { }

    const updated = await getProjectTicketByIdAction(ticketId)
    return { success: true, data: updated.data }
  } catch (err: any) {
    console.error('[Tickets] updateTicketStatusAction error:', err)
    return { success: false, error: err.message || 'Failed to update ticket status' }
  }
}

// ---------------------------------------------------------------------------
// 6. Reassign Ticket Action (Project Manager / Admin Only)
// ---------------------------------------------------------------------------
export async function reassignTicketAction(
  ticketId: string,
  newAssigneeId: string,
  remarks?: string
): Promise<TicketActionResponse<ProjectTicket>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()
    const { data: ticket } = await getProjectTicketByIdAction(ticketId)
    if (!ticket) return { success: false, error: 'Ticket not found' }

    const isPM = ticket.project_manager_profile?.id === user.id
    const isAdmin = user.role === 'Admin' || user.is_hod

    if (!isAdmin && !isPM) {
      return { success: false, error: 'Only Project Managers and Administrators can reassign tickets.' }
    }

    // Validate new assignee is a member of the project team
    const { data: teamMembers } = await getProjectTeamMembersForTicketAction(ticket.project_id)
    const validIds = (teamMembers || []).map((m) => m.id)
    if (!validIds.includes(newAssigneeId)) {
      return { success: false, error: 'Assigned employee must be a member of this project team.' }
    }

    const oldAssigneeId = ticket.assigned_to
    if (oldAssigneeId === newAssigneeId) {
      return { success: true, data: ticket }
    }

    const now = new Date().toISOString()

    // DB Update
    try {
      await admin
        .from('project_tickets')
        .update({ assigned_to: newAssigneeId, updated_at: now })
        .eq('id', ticketId)
    } catch { }

    // Fallback store
    const store = readTicketsStore()
    const sIdx = store.tickets.findIndex((t) => t.id === ticketId)
    if (sIdx !== -1) {
      store.tickets[sIdx].assigned_to = newAssigneeId
      store.tickets[sIdx].updated_at = now
      writeTicketsStore(store)
    }

    // Log History
    const historyEntry: ProjectTicketHistory = {
      id: crypto.randomUUID(),
      ticket_id: ticketId,
      action: 'REASSIGNED',
      old_value: oldAssigneeId,
      new_value: newAssigneeId,
      changed_by: user.id,
      remarks: remarks || 'Ticket reassigned to another team member',
      created_at: now,
    }

    let histSaved = false
    try {
      const { error: histErr } = await admin.from('project_ticket_history').insert(historyEntry)
      if (!histErr) histSaved = true
    } catch { }

    if (!histSaved) {
      const s = readTicketsStore()
      s.history.push(historyEntry)
      writeTicketsStore(s)
    }

    // Send Notification to Newly Assigned Employee
    const changerName = user.employee_name || 'Project Manager'
    const notif: TicketNotificationRecord = {
      id: crypto.randomUUID(),
      user_id: newAssigneeId,
      title: `Ticket Reassigned: ${ticket.ticket_number}`,
      message: `${changerName} assigned ticket "${ticket.title}" to you.`,
      link: `/my-tickets?ticket=${ticketId}`,
      ticket_id: ticketId,
      project_id: ticket.project_id,
      sender_id: user.id,
      sender_name: changerName,
      type: 'ticket',
      is_read: false,
      created_at: now,
    }

    try {
      await admin.from('notifications').insert({
        user_id: newAssigneeId,
        title: notif.title,
        message: notif.message,
        link: notif.link,
        type: 'ticket',
        is_read: false,
        metadata: { ticket_id: ticketId, project_id: ticket.project_id },
      })
    } catch { }
    writeTicketNotification(notif)

    try {
      revalidatePath(`/projects/${ticket.project_id}`)
      revalidatePath('/my-tickets')
    } catch { }

    const updated = await getProjectTicketByIdAction(ticketId)
    return { success: true, data: updated.data }
  } catch (err: any) {
    console.error('[Tickets] reassignTicketAction error:', err)
    return { success: false, error: err.message || 'Failed to reassign ticket' }
  }
}

// ---------------------------------------------------------------------------
// 7. Add Ticket Comment / Reply (Two-Way Communication)
// ---------------------------------------------------------------------------
export async function addTicketCommentAction(
  ticketId: string,
  formData: FormData
): Promise<TicketActionResponse<ProjectTicketComment>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const message = (formData.get('message') as string)?.trim()
    const attachmentFile = formData.get('attachment') as File | null

    if (!message && (!attachmentFile || attachmentFile.size === 0)) {
      return { success: false, error: 'Message or attachment is required.' }
    }

    const { validateUploadedFile, generateSafeStorageKey } = await import('@/lib/security/file-upload-guard')
    let validatedAttachment: Awaited<ReturnType<typeof validateUploadedFile>> | null = null
    if (attachmentFile && attachmentFile.size > 0) {
      validatedAttachment = await validateUploadedFile(attachmentFile, {
        profile: 'DOCUMENT',
        maxSizeBytes: 5 * 1024 * 1024,
        userId: user.id,
        employeeIdNumber: user.employee_id,
        employeeName: user.employee_name,
        context: `ticket_comment:${ticketId}`,
      })
      if (!validatedAttachment.valid) {
        return { success: false, error: validatedAttachment.error }
      }
    }

    const admin = await createAdminClient()
    const { data: ticket } = await getProjectTicketByIdAction(ticketId)
    if (!ticket) return { success: false, error: 'Ticket not found' }

    // Participant verification: user must be requester, assignee, PM, or Admin
    const isRequester = ticket.raised_by === user.id
    const isAssignee = ticket.assigned_to === user.id
    const isPM = ticket.project_manager_profile?.id === user.id
    const isAdmin = user.role === 'Admin' || user.is_hod

    if (!isRequester && !isAssignee && !isPM && !isAdmin) {
      return { success: false, error: 'Unauthorized to participate in this ticket conversation.' }
    }

    const commentId = crypto.randomUUID()
    const now = new Date().toISOString()

    const senderName = user.employee_name || (user.role === 'Admin' ? 'Admin' : 'User')
    const profileObj: any = {
      id: user.id,
      name: senderName,
      employee_id: user.employee_id,
      role: user.role || 'Member',
      designation: user.designation || null,
      department: user.department || null,
    }
    await attachProfilePhotos(admin, [profileObj])

    const commentData: ProjectTicketComment = {
      id: commentId,
      ticket_id: ticketId,
      sender_id: user.id,
      message: message || '',
      created_at: now,
      updated_at: now,
      sender_profile: profileObj,
    }

    // DB Insert Comment
    let dbCommSaved = false
    try {
      const { error: insCommErr } = await admin.from('project_ticket_comments').insert({
        id: commentId,
        ticket_id: ticketId,
        sender_id: user.id,
        message: message || '',
        created_at: now,
        updated_at: now,
      })
      if (!insCommErr) dbCommSaved = true
    } catch { }

    // Fallback store
    const store = readTicketsStore()
    if (!dbCommSaved || !store.comments.some((c) => c.id === commentId)) {
      store.comments.push(commentData)
      writeTicketsStore(store)
    }

    // Handle Comment Attachment
    if (validatedAttachment && validatedAttachment.valid) {
      const storagePath = generateSafeStorageKey(
        `projects/${ticket.project_id}/tickets/${ticketId}/comments`,
        validatedAttachment.extension
      )
      const fileBuffer = validatedAttachment.buffer

      const { error: uploadErr } = await admin.storage
        .from('project-files')
        .upload(storagePath, fileBuffer, {
          contentType: validatedAttachment.contentType,
          upsert: false,
        })

      if (!uploadErr) {
        const attId = crypto.randomUUID()
        const attRecord: ProjectTicketAttachment = {
          id: attId,
          ticket_id: ticketId,
          comment_id: commentId,
          uploaded_by: user.id,
          file_name: validatedAttachment.sanitizedName,
          file_path: storagePath,
          file_type: validatedAttachment.contentType,
          file_size: validatedAttachment.byteLength,
          created_at: now,
        }

        let attSaved = false
        try {
          const { error: insAttErr } = await admin.from('project_ticket_attachments').insert(attRecord)
          if (!insAttErr) attSaved = true
        } catch { }

        if (!attSaved) {
          const s = readTicketsStore()
          s.attachments.push(attRecord)
          writeTicketsStore(s)
        }

        commentData.attachments = [attRecord]
      }
    }

    // Update ticket's updated_at timestamp
    try {
      await admin.from('project_tickets').update({ updated_at: now }).eq('id', ticketId)
    } catch {
      const store = readTicketsStore()
      const tIdx = store.tickets.findIndex((t) => t.id === ticketId)
      if (tIdx !== -1) {
        store.tickets[tIdx].updated_at = now
        writeTicketsStore(store)
      }
    }

    // Send Notification to the Other Participant
    const notifyIds = new Set<string>()
    if (isRequester) {
      notifyIds.add(ticket.assigned_to)
    } else if (isAssignee) {
      notifyIds.add(ticket.raised_by)
    } else {
      // PM or Admin replied: notify both
      notifyIds.add(ticket.raised_by)
      notifyIds.add(ticket.assigned_to)
    }
    notifyIds.delete(user.id)

    const snippet = message ? (message.length > 80 ? `${message.slice(0, 80)}...` : message) : 'sent an attachment'

    const notifsToInsert = Array.from(notifyIds).map(recipientId => {
      const notif: TicketNotificationRecord = {
        id: crypto.randomUUID(),
        user_id: recipientId,
        title: `Reply on ${ticket.ticket_number}`,
        message: `${senderName}: "${snippet}"`,
        link: `/my-tickets?ticket=${ticketId}`,
        ticket_id: ticketId,
        project_id: ticket.project_id,
        sender_id: user.id,
        sender_name: senderName,
        type: 'ticket',
        is_read: false,
        created_at: now,
      }
      writeTicketNotification(notif)
      return {
        user_id: recipientId,
        title: notif.title,
        message: notif.message,
        link: notif.link,
        type: 'ticket',
        is_read: false,
        metadata: { ticket_id: ticketId, project_id: ticket.project_id },
      }
    })

    if (notifsToInsert.length > 0) {
      try {
        await admin.from('notifications').insert(notifsToInsert)
      } catch { }
    }

    try {
      revalidatePath(`/projects/${ticket.project_id}`)
      revalidatePath('/my-tickets')
    } catch { }

    return { success: true, data: commentData }
  } catch (err: any) {
    console.error('[Tickets] addTicketCommentAction error:', err)
    return { success: false, error: err.message || 'Failed to send comment' }
  }
}

// ---------------------------------------------------------------------------
// 8. Global "My Tickets" Workspace Action
// ---------------------------------------------------------------------------
export async function getMyTicketsAction(filters?: {
  type?: 'all' | 'raised' | 'assigned'
  status?: string
  priority?: string
  search?: string
}): Promise<
  TicketActionResponse<{
    raisedTickets: ProjectTicket[]
    assignedTickets: ProjectTicket[]
    stats: TicketDashboardStats
  }>
> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()
    let allUserTickets: ProjectTicket[] = []

    // 1. Try DB Query
    try {
      const { data, error } = await admin
        .from('project_tickets')
        .select(`
          *,
          project:projects(id, name, project_id_display),
          requester:profiles!project_tickets_raised_by_fkey(id, first_name, last_name, employee_id, designation, department),
          assignee:profiles!project_tickets_assigned_to_fkey(id, first_name, last_name, employee_id, designation, department)
        `)
        .or(`raised_by.eq.${user.id},assigned_to.eq.${user.id}`)
        .order('created_at', { ascending: false })

      if (!error && data) {
        allUserTickets = data.map((t: any) => ({
          ...t,
          project_name: t.project?.name,
          project_code: t.project?.project_id_display,
          requester_profile: t.requester
            ? {
              id: t.requester.id,
              name: `${t.requester.first_name || ''} ${t.requester.last_name || ''}`.trim() || 'Employee',
              first_name: t.requester.first_name,
              last_name: t.requester.last_name,
              employee_id: t.requester.employee_id,
              designation: t.requester.designation,
              department: t.requester.department,
            }
            : undefined,
          assignee_profile: t.assignee
            ? {
              id: t.assignee.id,
              name: `${t.assignee.first_name || ''} ${t.assignee.last_name || ''}`.trim() || 'Employee',
              first_name: t.assignee.first_name,
              last_name: t.assignee.last_name,
              employee_id: t.assignee.employee_id,
              designation: t.assignee.designation,
              department: t.assignee.department,
            }
            : undefined,
        }))
      }
    } catch {
      // Fallback
    }

    // Fallback store
    if (allUserTickets.length === 0) {
      const store = readTicketsStore()
      allUserTickets = store.tickets.filter(
        (t) => t.raised_by === user.id || t.assigned_to === user.id
      )

      // Hydrate profiles from DB
      const userIds = new Set<string>()
      allUserTickets.forEach((t) => {
        if (t.raised_by) userIds.add(t.raised_by)
        if (t.assigned_to) userIds.add(t.assigned_to)
      })

      if (userIds.size > 0) {
        const { data: profs } = await admin
          .from('profiles')
          .select('id, first_name, last_name, employee_id, designation, department')
          .in('id', Array.from(userIds))

        const profMap = new Map<string, TicketUserProfile>()
          ; (profs || []).forEach((p: any) => {
            profMap.set(p.id, {
              id: p.id,
              name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Employee',
              first_name: p.first_name,
              last_name: p.last_name,
              employee_id: p.employee_id,
              designation: p.designation,
              department: p.department,
            })
          })

        allUserTickets = allUserTickets.map((t) => ({
          ...t,
          requester_profile: profMap.get(t.raised_by) || t.requester_profile,
          assignee_profile: profMap.get(t.assigned_to) || t.assignee_profile,
        }))
      }
    }

    // Attach photos
    const allProfilesToPhoto: any[] = []
    allUserTickets.forEach((t) => {
      if (t.requester_profile) allProfilesToPhoto.push(t.requester_profile)
      if (t.assignee_profile) allProfilesToPhoto.push(t.assignee_profile)
    })
    if (allProfilesToPhoto.length > 0) {
      await attachProfilePhotos(admin, allProfilesToPhoto)
    }

    // Compute Global Stats for User
    const stats: TicketDashboardStats = {
      total: allUserTickets.length,
      open: allUserTickets.filter((t) => t.status === 'OPEN').length,
      in_progress: allUserTickets.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'ACKNOWLEDGED').length,
      on_hold: allUserTickets.filter((t) => t.status === 'ON_HOLD').length,
      resolved: allUserTickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length,
      urgent: allUserTickets.filter((t) => t.priority === 'URGENT').length,
    }

    // Split into Raised vs Assigned
    let raisedTickets = allUserTickets.filter((t) => t.raised_by === user.id)
    let assignedTickets = allUserTickets.filter((t) => t.assigned_to === user.id)

    // Filter helper
    const applyFilter = (list: ProjectTicket[]) => {
      return list.filter((t) => {
        if (filters?.status && filters.status !== 'ALL') {
          if (t.status.toUpperCase() !== filters.status.toUpperCase()) return false
        }
        if (filters?.priority && filters.priority !== 'ALL') {
          if (t.priority.toUpperCase() !== filters.priority.toUpperCase()) return false
        }
        if (filters?.search) {
          const q = filters.search.toLowerCase()
          const matches =
            t.ticket_number.toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q) ||
            (t.project_name || '').toLowerCase().includes(q) ||
            (t.requester_profile?.name || '').toLowerCase().includes(q) ||
            (t.assignee_profile?.name || '').toLowerCase().includes(q)
          if (!matches) return false
        }
        return true
      })
    }

    raisedTickets = applyFilter(raisedTickets)
    assignedTickets = applyFilter(assignedTickets)

    return {
      success: true,
      data: {
        raisedTickets,
        assignedTickets,
        stats,
      },
    }
  } catch (err: any) {
    console.error('[Tickets] getMyTicketsAction error:', err)
    return { success: false, error: err.message || 'Failed to fetch tickets' }
  }
}

// ---------------------------------------------------------------------------
// 9. Get Ticket Attachment Signed Download/Preview URL
// ---------------------------------------------------------------------------
export async function getTicketAttachmentUrlAction(
  filePath: string,
  downloadName?: string
): Promise<TicketActionResponse<string>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const { getSafeSignedUrlOptions } = await import('@/lib/security/file-upload-guard')
    const admin = await createAdminClient()
    const { data, error } = await admin.storage
      .from('project-files')
      .createSignedUrl(filePath, 300, downloadName ? getSafeSignedUrlOptions(downloadName) : undefined)

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to generate signed URL' }
    }

    return { success: true, data: data.signedUrl }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to get attachment URL' }
  }
}
