'use server'

import { createAdminClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { attachProfilePhotos } from '@/lib/utils/profile-photos'
import { checkRateLimit } from '@/lib/utils/rate-limiter'
import { assertProjectNotFrozen } from '@/lib/actions/projects'

let isBucketVerified = false

export interface ProjectFileMetadata {
  id: string
  project_id: string
  uploaded_by: string
  file_name: string
  storage_path: string
  file_size: number
  mime_type: string
  created_at: string
  updated_at: string
  profile?: {
    first_name: string
    last_name: string | null
    employee_id?: string | null
    profile_photo?: string | null
  }
}

async function checkUserProjectAccess(admin: any, projectId: string, user: any): Promise<boolean> {
  const isGlobalAdminOrManager = user.role === 'Admin' || user.is_hod
  if (isGlobalAdminOrManager) return true

  const { data: pCheck } = await admin.from('projects').select('project_manager_id').eq('id', projectId).single()
  if (pCheck?.project_manager_id === user.id) return true

  const { data: mCheck } = await admin.from('project_members').select('id').eq('project_id', projectId).eq('user_id', user.id)
  if (mCheck && mCheck.length > 0) return true

  const { data: tCheck } = await admin.from('tasks').select('id').eq('project_id', projectId)
  if (tCheck && tCheck.length > 0) {
    const taskIds = tCheck.map((t: any) => t.id)
    const { data: taCheck } = await admin.from('task_assignees').select('id').in('task_id', taskIds).eq('user_id', user.id).limit(1)
    if (taCheck && taCheck.length > 0) return true
  }

  return false
}

export async function uploadProjectFileAction(projectId: string, formData: FormData) {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const rl = checkRateLimit(`upload:${user.id}`, 20, 60 * 1000)
    if (!rl.success) {
      return { success: false, error: `Too many upload requests. Please wait ${rl.retryAfterSeconds || 10} seconds.` }
    }

    const file = formData.get('file') as File
    if (!file) return { success: false, error: 'No file provided' }

    // Validate size (e.g. max 50MB)
    const MAX_SIZE = 50 * 1024 * 1024
    if (file.size > MAX_SIZE) {
      return { success: false, error: 'File size exceeds 50MB limit' }
    }

    // Validate type (block executables)
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.sh', '.ps1']
    const fileName = file.name
    const fileExt = fileName.substring(fileName.lastIndexOf('.')).toLowerCase()
    
    if (dangerousExtensions.includes(fileExt)) {
      return { success: false, error: 'Executable files are not allowed' }
    }

    const admin = await createAdminClient()

    // Authorization check
    const isAuthorized = await checkUserProjectAccess(admin, projectId, user)
    if (!isAuthorized) {
      return { success: false, error: 'Unauthorized to upload files to this project' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    // Verify bucket existence once
    if (!isBucketVerified) {
      const { data: buckets } = await admin.storage.listBuckets()
      if (!buckets?.find(b => b.name === 'project-files')) {
        await admin.storage.createBucket('project-files', { public: false })
      }
      isBucketVerified = true
    }

    const uniqueId = crypto.randomUUID()
    const sanitizedName = fileName.replace(/[^a-zA-Z0-9.\-_]/g, '_')
    const storagePath = `${projectId}/${uniqueId}-${sanitizedName}`

    const fileBuffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await admin.storage
      .from('project-files')
      .upload(storagePath, fileBuffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: false
      })

    if (uploadError) {
      if (uploadError.message?.toLowerCase().includes('bucket') || uploadError.message?.toLowerCase().includes('not found')) {
        isBucketVerified = false // Invalidate cache on bucket configuration changes
      }
      return { success: false, error: uploadError.message }
    }

    // Insert metadata
    const { data: inserted, error: insertError } = await admin
      .from('project_files')
      .insert({
        project_id: projectId,
        uploaded_by: user.id,
        file_name: fileName,
        storage_path: storagePath,
        file_size: file.size,
        mime_type: file.type
      })
      .select(`
        *,
        profile:profiles!project_files_uploaded_by_fkey(first_name, last_name, employee_id)
      `)
      .single()

    if (insertError) {
      // Rollback storage
      await admin.storage.from('project-files').remove([storagePath])
      
      // If table doesn't exist, provide a clear error message
      if (insertError.code === 'PGRST205' || insertError.message.includes('does not exist')) {
         return { success: false, error: 'The project_files table has not been created in the database. Please run the provided SQL migration.' }
      }
      return { success: false, error: insertError.message }
    }

    let prof = inserted?.profile
    if (Array.isArray(prof)) prof = prof[0] || null
    if (inserted) {
      inserted.profile = prof
      if (prof) {
        await attachProfilePhotos(admin, [prof])
      }
    }

    revalidatePath(`/projects/${projectId}`)
    return { success: true, data: inserted }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to upload project file' }
  }
}

export async function getProjectFilesAction(projectId: string): Promise<{ success: boolean; data?: ProjectFileMetadata[]; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    // Authorization check
    const isAuthorized = await checkUserProjectAccess(admin, projectId, user)
    if (!isAuthorized) {
      return { success: false, error: 'Unauthorized to view these files' }
    }

    const { data, error } = await admin
      .from('project_files')
      .select(`
        *,
        profile:profiles!project_files_uploaded_by_fkey(first_name, last_name, employee_id)
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })

    if (error) {
      if (error.code === 'PGRST205') return { success: true, data: [] }
      return { success: false, error: error.message }
    }

    const allProfiles: any[] = []
    const normalizedData = (data || []).map((row: any) => {
      let prof = row.profile
      if (Array.isArray(prof)) prof = prof[0] || null
      if (prof) allProfiles.push(prof)
      return {
        ...row,
        profile: prof
      }
    })

    if (allProfiles.length > 0) {
      await attachProfilePhotos(admin, allProfiles)
    }

    return { success: true, data: normalizedData }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch project files' }
  }
}

export async function deleteProjectFileAction(fileId: string, storagePath: string, projectId: string) {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    // Authorization: only Admin, HOD, or Project Manager can delete, or the uploader.
    let canDelete = user.role === 'Admin' || user.is_hod
    
    if (!canDelete) {
      const { data: pCheck } = await admin.from('projects').select('project_manager_id').eq('id', projectId).single()
      if (pCheck?.project_manager_id === user.id) {
        canDelete = true
      } else {
        const { data: fCheck } = await admin.from('project_files').select('uploaded_by').eq('id', fileId).single()
        if (fCheck?.uploaded_by === user.id) {
          canDelete = true
        }
      }
    }

    if (!canDelete) {
      return { success: false, error: 'Unauthorized to delete this file' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    // Delete from storage first
    const { error: storageError } = await admin.storage.from('project-files').remove([storagePath])
    if (storageError) {
      console.warn(`Storage file removal warning: ${storageError.message}`)
    }

    // Delete metadata
    const { error: dbError } = await admin.from('project_files').delete().eq('id', fileId)
    if (dbError) {
      return { success: false, error: `Metadata deletion failed: ${dbError.message}` }
    }

    revalidatePath(`/projects/${projectId}`)
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete file' }
  }
}

export async function getProjectFileDownloadUrlAction(
  storagePath: string,
  projectId: string,
  options?: { download?: boolean | string }
) {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    // Authorization check
    const isAuthorized = await checkUserProjectAccess(admin, projectId, user)
    if (!isAuthorized) {
      return { success: false, error: 'Unauthorized to download this file' }
    }

    // 300-second (5 min) signed URL
    const { data, error } = await admin.storage
      .from('project-files')
      .createSignedUrl(storagePath, 300, options ? { download: options.download } : undefined)
    
    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to generate download URL' }
    }

    return { success: true, data: data.signedUrl }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to get download URL' }
  }
}

export async function updateProjectFileAction(
  projectId: string,
  fileId: string,
  formData: FormData
): Promise<{ success: boolean; data?: ProjectFileMetadata; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    // Authorization: only Admin, HOD, or Project Manager can edit, or the uploader.
    let canEdit = user.role === 'Admin' || user.is_hod
    if (!canEdit) {
      const { data: pCheck } = await admin.from('projects').select('project_manager_id').eq('id', projectId).single()
      if (pCheck?.project_manager_id === user.id) {
        canEdit = true
      } else {
        const { data: fCheck } = await admin.from('project_files').select('uploaded_by').eq('id', fileId).single()
        if (fCheck?.uploaded_by === user.id) {
          canEdit = true
        }
      }
    }

    if (!canEdit) {
      return { success: false, error: 'Unauthorized to edit this file' }
    }

    const frozenError = await assertProjectNotFrozen(projectId, user, admin)
    if (frozenError) {
      return { success: false, error: frozenError }
    }

    const newName = (formData.get('name') as string)?.trim()
    const file = formData.get('file') as File | null

    if (!newName && !file) {
      return { success: false, error: 'No update data provided' }
    }

    // Get current file record
    const { data: currentFile, error: fetchErr } = await admin
      .from('project_files')
      .select('*')
      .eq('id', fileId)
      .eq('project_id', projectId)
      .single()

    if (fetchErr || !currentFile) {
      return { success: false, error: fetchErr?.message || 'File not found' }
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString()
    }

    if (newName) {
      updatePayload.file_name = newName
    }

    if (file && file.size > 0) {
      const MAX_SIZE = 50 * 1024 * 1024
      if (file.size > MAX_SIZE) {
        return { success: false, error: 'File size exceeds 50MB limit' }
      }

      const dangerousExtensions = ['.exe', '.bat', '.cmd', '.sh', '.ps1']
      const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase()
      if (dangerousExtensions.includes(fileExt)) {
        return { success: false, error: 'Executable files are not allowed' }
      }

      // Create bucket if it doesn't exist
      const { data: buckets } = await admin.storage.listBuckets()
      if (!buckets?.find((b: any) => b.name === 'project-files')) {
        await admin.storage.createBucket('project-files', { public: false })
      }

      const uniqueId = crypto.randomUUID()
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_')
      const storagePath = `${projectId}/${uniqueId}-${sanitizedName}`

      const fileBuffer = Buffer.from(await file.arrayBuffer())

      const { error: uploadError } = await admin.storage
        .from('project-files')
        .upload(storagePath, fileBuffer, {
          contentType: file.type || 'application/octet-stream',
          upsert: false
        })

      if (uploadError) {
        return { success: false, error: uploadError.message }
      }

      // Delete old file from storage if existing
      if (currentFile.storage_path) {
        await admin.storage.from('project-files').remove([currentFile.storage_path])
      }

      updatePayload.storage_path = storagePath
      updatePayload.file_size = file.size
      updatePayload.mime_type = file.type || 'application/octet-stream'
      if (!newName || newName === currentFile.file_name) {
        updatePayload.file_name = file.name
      } else {
        const fileExt = file.name.includes('.') ? file.name.substring(file.name.lastIndexOf('.')) : ''
        if (!newName.includes('.') && fileExt) {
          updatePayload.file_name = `${newName}${fileExt}`
        } else {
          updatePayload.file_name = newName
        }
      }
    }

    const { data: updated, error: updateError } = await admin
      .from('project_files')
      .update(updatePayload)
      .eq('id', fileId)
      .select(`
        *,
        profile:profiles!project_files_uploaded_by_fkey(first_name, last_name, employee_id)
      `)
      .single()

    if (updateError) {
      return { success: false, error: updateError.message }
    }

    let prof = updated?.profile
    if (Array.isArray(prof)) prof = prof[0] || null
    if (updated) {
      updated.profile = prof
      if (prof) {
        await attachProfilePhotos(admin, [prof])
      }
    }

    revalidatePath(`/projects/${projectId}`)
    return { success: true, data: updated }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update file' }
  }
}

export async function getProjectFileByIdAction(
  projectId: string,
  fileId: string
): Promise<{
  success: boolean
  data?: {
    file: ProjectFileMetadata
    viewUrl: string
    projectName?: string
    projectIdDisplay?: string
  }
  error?: string
}> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const admin = await createAdminClient()

    const isAuthorized = await checkUserProjectAccess(admin, projectId, user)
    if (!isAuthorized) {
      return { success: false, error: 'Unauthorized to view this file' }
    }

    const [fileRes, projectRes] = await Promise.all([
      admin
        .from('project_files')
        .select(`
          *,
          profile:profiles!project_files_uploaded_by_fkey(first_name, last_name, employee_id)
        `)
        .eq('project_id', projectId)
        .eq('id', fileId)
        .single(),
      admin
        .from('projects')
        .select('name, project_id_display')
        .eq('id', projectId)
        .single(),
    ])

    if (fileRes.error || !fileRes.data) {
      return { success: false, error: fileRes.error?.message || 'File not found' }
    }

    let prof = fileRes.data.profile
    if (Array.isArray(prof)) prof = prof[0] || null
    if (prof) {
      await attachProfilePhotos(admin, [prof])
    }

    const file: ProjectFileMetadata = {
      ...fileRes.data,
      profile: prof,
    }

    // 1-hour signed URL for viewing
    const { data: storageData, error: storageError } = await admin.storage
      .from('project-files')
      .createSignedUrl(file.storage_path, 3600)

    if (storageError || !storageData) {
      return { success: false, error: storageError?.message || 'Failed to generate view URL' }
    }

    return {
      success: true,
      data: {
        file,
        viewUrl: storageData.signedUrl,
        projectName: projectRes.data?.name,
        projectIdDisplay: projectRes.data?.project_id_display,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to load file' }
  }
}
