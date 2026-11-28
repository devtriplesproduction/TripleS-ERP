'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  getProjectFilesAction,
  uploadProjectFileAction,
  deleteProjectFileAction,
  getProjectFileDownloadUrlAction,
  updateProjectFileAction,
  ProjectFileMetadata,
} from '@/lib/actions/project-files'
import { DocumentUploadSection, DocumentItem } from '@/components/documents/DocumentUploadSection'
import { Folder } from 'lucide-react'
import { toast } from 'sonner'

interface ProjectFilesTabProps {
  projectId: string
  canUpload?: boolean
  canDelete?: boolean
  canEdit?: boolean
}

export function ProjectFilesTab({
  projectId,
  canUpload = true,
  canDelete = true,
  canEdit = true,
}: ProjectFilesTabProps) {
  const router = useRouter()
  const [files, setFiles] = useState<ProjectFileMetadata[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)

  const fetchFiles = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    try {
      const res = await getProjectFilesAction(projectId)
      if (res.success && res.data) {
        setFiles(res.data)
      } else {
        if (res.error?.includes('project_files table has not been created') || res.error?.includes('does not exist')) {
          setFiles([])
        } else {
          toast.error(res.error || 'Failed to fetch project files')
        }
      }
    } catch (err: any) {
      toast.error(err.message || 'Error loading project files')
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    fetchFiles()
  }, [fetchFiles])

  const handleUploadFiles = async (selectedFiles: File[]) => {
    if (!selectedFiles || selectedFiles.length === 0 || uploading) return

    setUploading(true)
    const newlyAdded: ProjectFileMetadata[] = []
    const toastId = toast.loading(
      selectedFiles.length > 1
        ? `Uploading 1 of ${selectedFiles.length} files...`
        : `Uploading "${selectedFiles[0].name}"...`
    )

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i]
        if (selectedFiles.length > 1) {
          toast.loading(`Uploading ${i + 1} of ${selectedFiles.length}: "${file.name}"...`, { id: toastId })
        }
        const formData = new FormData()
        formData.append('file', file)

        const res = await uploadProjectFileAction(projectId, formData)
        if (res.success && res.data) {
          newlyAdded.push(res.data)
        } else {
          toast.error(res.error || `Failed to upload "${file.name}"`)
        }
      }

      toast.dismiss(toastId)
      if (newlyAdded.length > 0) {
        // Optimistically update the files list so user sees them immediately
        setFiles((prev) => [
          ...newlyAdded,
          ...prev.filter((p) => !newlyAdded.some((n) => n.id === p.id)),
        ])

        toast.success(
          newlyAdded.length > 1
            ? `${newlyAdded.length} files uploaded successfully`
            : `"${newlyAdded[0].file_name}" uploaded successfully`
        )

        // Sync with server in background
        fetchFiles()
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      toast.error(err.message || 'Failed to complete file upload')
    } finally {
      setUploading(false)
    }
  }

  const handleViewFile = (doc: DocumentItem) => {
    if (!doc.id) {
      toast.error('File ID missing')
      return
    }
    router.push(`/projects/${projectId}/files/${doc.id}`)
  }

  const handleDownloadFile = async (doc: DocumentItem) => {
    if (!doc.path) {
      toast.error('File storage path missing')
      return
    }

    const toastId = toast.loading(`Preparing download for "${doc.name}"...`)
    try {
      const res = await getProjectFileDownloadUrlAction(doc.path, projectId, { download: doc.name })
      if (!res.success || !res.data) {
        toast.dismiss(toastId)
        toast.error(res.error || 'Failed to generate download link')
        return
      }

      // Fetch file as blob to guarantee native browser download across cross-origin storage
      try {
        const response = await fetch(res.data)
        if (!response.ok) throw new Error('Download request failed')
        const blob = await response.blob()
        const blobUrl = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = blobUrl
        a.download = doc.name
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500)
        toast.dismiss(toastId)
        toast.success(`Downloaded "${doc.name}"`)
      } catch {
        // Fallback: direct navigation with attachment Content-Disposition header
        const a = document.createElement('a')
        a.href = res.data
        a.download = doc.name
        a.target = '_blank'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        toast.dismiss(toastId)
        toast.success(`Download started for "${doc.name}"`)
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      toast.error(err.message || 'Failed to download file')
    }
  }

  const handleDeleteFile = async (doc: DocumentItem) => {
    if (!doc.id || !doc.path) {
      toast.error('File details missing')
      return
    }

    const toastId = toast.loading(`Deleting "${doc.name}"...`)
    try {
      const res = await deleteProjectFileAction(doc.id, doc.path, projectId)
      toast.dismiss(toastId)
      if (res.success) {
        setFiles((prev) => prev.filter((f) => f.id !== doc.id))
        toast.success(`"${doc.name}" deleted successfully`)
      } else {
        toast.error(res.error || 'Failed to delete file')
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      toast.error(err.message || 'Failed to delete file')
    }
  }

  const handleSaveEditFile = async (
    doc: DocumentItem,
    index: number,
    data: { name: string; file?: File }
  ) => {
    if (!doc || !doc.id) {
      toast.error('File ID missing')
      return
    }

    const toastId = toast.loading(
      data.file ? `Replacing "${doc.name}" with "${data.file.name}"...` : `Updating "${doc.name}"...`
    )

    try {
      const formData = new FormData()
      formData.append('name', data.name)
      if (data.file) {
        formData.append('file', data.file)
      }

      const res = await updateProjectFileAction(projectId, doc.id, formData)
      toast.dismiss(toastId)
      if (res.success && res.data) {
        setFiles((prev) =>
          prev.map((f) => (f.id === doc.id ? res.data! : f))
        )
        toast.success(
          data.file ? `File replaced with "${res.data.file_name}"` : 'File updated successfully'
        )
      } else {
        toast.error(res.error || 'Failed to update file')
        throw new Error(res.error || 'Failed to update file')
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      toast.error(err.message || 'Failed to update file')
      throw err
    }
  }

  const documentItems: DocumentItem[] = files.map((f) => {
    const uploaderName = f.profile
      ? `${f.profile.first_name} ${f.profile.last_name || ''}`.trim()
      : undefined

    return {
      id: f.id,
      name: f.file_name,
      size: f.file_size,
      type: f.mime_type,
      created_at: f.created_at,
      path: f.storage_path,
      uploaded_by: uploaderName
        ? {
          name: uploaderName,
          avatar: f.profile?.profile_photo || null,
        }
        : undefined,
      raw: f,
    }
  })

  return (
    <>
      <DocumentUploadSection
        title="Project Files"
        hideIcon
        hideDescription
        documents={documentItems}
        onUpload={handleUploadFiles}
        onView={handleViewFile}
        onDownload={handleDownloadFile}
        onDelete={handleDeleteFile}
        onSaveEdit={handleSaveEditFile}
        canEdit={canEdit}
        isUploading={uploading}
        isLoading={loading}
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp,.zip"
        maxSizeBytes={50 * 1024 * 1024}
        maxSizeLabel="50MB"
        canUpload={canUpload}
        canDelete={canDelete}
        uploadButtonText="Upload File"
        emptyStateTitle="No files uploaded yet"
        emptyStateDescription="Upload project requirements, design assets, or final deliverables here. Files will be accessible to all team members."
      />
    </>
  )
}
