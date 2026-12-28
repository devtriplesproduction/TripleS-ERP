'use server'

import { getCurrentUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import {
  validateUploadedFile,
  generateSafeStorageKey,
} from '@/lib/security/file-upload-guard'

/**
 * Secure server-side upload for EOD field photos.
 */
export async function uploadEodPhotoAction(
  formData: FormData
): Promise<{ success: boolean; path?: string; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const file = formData.get('file') as File | null
    const employeeId = (formData.get('employee_id') as string) || user.id
    if (!file) return { success: false, error: 'No file provided' }

    const validation = await validateUploadedFile(file, {
      profile: 'IMAGE_ONLY',
      maxSizeBytes: 5 * 1024 * 1024,
      userId: user.id,
      employeeId,
      employeeIdNumber: user.employee_id,
      employeeName: user.employee_name,
      context: 'eod_field_photo',
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const admin = await createAdminClient()
    const storagePath = generateSafeStorageKey(employeeId, validation.extension)

    const { error: uploadError } = await admin.storage
      .from('eod_photos')
      .upload(storagePath, validation.buffer, {
        contentType: validation.contentType,
        upsert: false,
      })

    if (uploadError) {
      return { success: false, error: uploadError.message }
    }

    return { success: true, path: storagePath }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to upload EOD photo' }
  }
}

/**
 * Secure server-side upload for Leave medical certificates.
 */
export async function uploadLeaveCertificateAction(
  formData: FormData
): Promise<{ success: boolean; url?: string; path?: string; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) return { success: false, error: 'Authentication required' }

    const file = formData.get('file') as File | null
    const employeeId = (formData.get('employee_id') as string) || user.id
    if (!file) return { success: false, error: 'No file provided' }

    const validation = await validateUploadedFile(file, {
      profile: 'DOCUMENT',
      maxSizeBytes: 5 * 1024 * 1024,
      userId: user.id,
      employeeId,
      employeeIdNumber: user.employee_id,
      employeeName: user.employee_name,
      context: 'leave_medical_certificate',
    })
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const admin = await createAdminClient()
    const storagePath = generateSafeStorageKey(
      `leave-certificates/${employeeId}`,
      validation.extension
    )

    const { error: uploadError } = await admin.storage
      .from('leave_documents')
      .upload(storagePath, validation.buffer, {
        contentType: validation.contentType,
        upsert: false,
      })

    if (uploadError) {
      return { success: false, error: uploadError.message }
    }

    const { data: urlData } = admin.storage
      .from('leave_documents')
      .getPublicUrl(storagePath)

    return {
      success: true,
      path: storagePath,
      url: urlData?.publicUrl || '',
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to upload medical certificate' }
  }
}
