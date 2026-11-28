'use client'

import React, { useRef, useState } from 'react'
import { FileText, UploadCloud, Loader2, Plus } from 'lucide-react'
import { DocumentCard, getFileIcon, formatBytes } from './DocumentCard'
export { DocumentCard, getFileIcon, formatBytes } from './DocumentCard'
export type { DocumentCardProps } from './DocumentCard'
import { Button } from '@/components/ui/button'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

export interface DocumentItem {
  id?: string
  name: string
  url?: string
  path?: string
  size?: number | string
  type?: string
  created_at?: string
  uploaded_by?: {
    name?: string
    avatar?: string | null
    initials?: string
  } | string
  raw?: any
}

export interface DocumentUploadSectionProps {
  title?: string
  description?: string
  icon?: React.ReactNode
  hideIcon?: boolean
  hideDescription?: boolean
  documents: DocumentItem[]
  onUpload: (files: File[]) => Promise<void> | void
  onDelete?: (document: DocumentItem, index: number) => Promise<void> | void
  onEdit?: (document: DocumentItem, index: number) => Promise<void> | void
  onSaveEdit?: (
    document: DocumentItem,
    index: number,
    data: { name: string; file?: File }
  ) => Promise<void> | void
  canEdit?: boolean
  onView?: (document: DocumentItem, index: number) => Promise<void> | void
  onDownload?: (document: DocumentItem, index: number) => Promise<void> | void
  isUploading?: boolean
  isLoading?: boolean
  accept?: string
  maxSizeBytes?: number
  maxSizeLabel?: string
  canUpload?: boolean
  canDelete?: boolean
  showUploadButtonInHeader?: boolean
  emptyStateTitle?: string
  emptyStateDescription?: string
  uploadButtonText?: string
  uploadButtonClassName?: string
  className?: string
  gridClassName?: string
}

export function DocumentUploadSection({
  title = 'Uploaded Documents',
  description = 'Files and documents related to this record.',
  icon,
  hideIcon = false,
  hideDescription = false,
  documents = [],
  onUpload,
  onDelete,
  onView,
  onDownload,
  onEdit,
  onSaveEdit,
  canEdit = true,
  isUploading = false,
  isLoading = false,
  accept = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip',
  maxSizeBytes = 10 * 1024 * 1024,
  maxSizeLabel = '10MB',
  canUpload = true,
  canDelete = true,
  showUploadButtonInHeader = true,
  emptyStateTitle,
  emptyStateDescription,
  uploadButtonText = 'Upload',
  uploadButtonClassName,
  className,
  gridClassName,
}: DocumentUploadSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [documentToDelete, setDocumentToDelete] = useState<{ doc: DocumentItem; index: number } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const dragCounter = useRef(0)

  const handleFiles = (files: File[]) => {
    if (!canUpload || isUploading) return

    const validFiles: File[] = []
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.sh', '.ps1']

    for (const file of files) {
      const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase()
      if (dangerousExtensions.includes(ext)) {
        toast.error(`"${file.name}" cannot be uploaded because executable files are not allowed.`)
        continue
      }
      if (maxSizeBytes && file.size > maxSizeBytes) {
        toast.error(`"${file.name}" exceeds the ${maxSizeLabel} file size limit.`)
        continue
      }
      validFiles.push(file)
    }

    if (validFiles.length > 0) {
      onUpload(validFiles)
    }
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFiles(Array.from(e.target.files))
      e.target.value = ''
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!canUpload || isUploading) return
    dragCounter.current += 1
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current -= 1
    if (dragCounter.current <= 0) {
      setIsDragging(false)
      dragCounter.current = 0
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!canUpload || isUploading) return
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    dragCounter.current = 0
    if (!canUpload || isUploading) return
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(Array.from(e.dataTransfer.files))
      e.dataTransfer.clearData()
    }
  }

  const openPicker = () => {
    if (canUpload && !isUploading) {
      fileInputRef.current?.click()
    }
  }

  return (
    <div className={cn('space-y-5', className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {!hideIcon && (
            <div className="w-10 h-10 rounded-xl bg-muted/50 dark:bg-zinc-900 border border-border/50 dark:border-zinc-800/80 text-foreground flex items-center justify-center shrink-0">
              {icon || <FileText className="w-5 h-5" />}
            </div>
          )}
          <div>
            <h3 className="text-2xl font-bold tracking-tight text-foreground">{title}</h3>
            {!hideDescription && description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
        </div>

        {canUpload && (
          <input
            type="file"
            ref={fileInputRef}
            multiple
            accept={accept}
            className="hidden"
            onChange={handleFileInputChange}
            disabled={isUploading}
          />
        )}

        {canUpload && showUploadButtonInHeader && (
          <div>
            <Button
              type="button"
              className={cn(
                "h-9 sm:h-10 px-3.5 sm:px-4 rounded-lg font-bold bg-foreground text-background hover:bg-foreground/90 shadow-xs tracking-wide text-xs sm:text-[13px] shrink-0 cursor-pointer",
                uploadButtonClassName
              )}
              onClick={openPicker}
              disabled={isUploading}
            >
              {isUploading ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} />
              )}
              <span>{isUploading ? 'Uploading...' : uploadButtonText}</span>
            </Button>
          </div>
        )}
      </div>

      {/* Main Drag-and-Drop Area */}
      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          'relative bg-card/30 border rounded-2xl p-5 transition-all duration-200',
          isDragging
            ? 'border-foreground/80 dark:border-zinc-300 bg-muted/30 dark:bg-zinc-900/60 ring-2 ring-foreground/20'
            : 'border-border/40'
        )}
      >
        {/* Active Drop Backdrop Overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-background/90 dark:bg-zinc-950/90 backdrop-blur-xs rounded-2xl border-2 border-dashed border-foreground/80 dark:border-zinc-300 pointer-events-none animate-in fade-in duration-150">
            <div className="w-14 h-14 rounded-2xl bg-muted dark:bg-zinc-900 border border-border/50 dark:border-zinc-700 text-foreground flex items-center justify-center mb-3 scale-110 transition-transform">
              <UploadCloud className="w-7 h-7" />
            </div>
            <p className="text-base font-semibold text-foreground">Drop files here to upload</p>
            <p className="text-xs text-muted-foreground mt-1">Up to {maxSizeLabel} per file</p>
          </div>
        )}

        {/* Loading Spinner during initial fetch */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground mb-3" />
            <p className="text-xs text-muted-foreground font-medium">Loading documents...</p>
          </div>
        ) : documents.length === 0 ? (
          /* Empty State / Interactive Drag & Drop Box */
          <div
            onClick={openPicker}
            className={cn(
              'cursor-pointer text-center py-14 px-6 border-2 border-dashed rounded-xl transition-all duration-200 group select-none',
              isDragging
                ? 'border-foreground/80 dark:border-zinc-300 bg-muted/40 dark:bg-zinc-900/60'
                : 'border-border/60 bg-muted/10 dark:bg-zinc-950/40 hover:border-foreground/60 hover:bg-muted/20'
            )}
          >
            {isUploading ? (
              <div className="flex flex-col items-center justify-center">
                <Loader2 className="w-10 h-10 animate-spin text-foreground mb-3" />
                <p className="font-semibold text-foreground text-sm">Uploading document(s)...</p>
                <p className="text-xs text-muted-foreground mt-1">Please wait while files are being securely stored</p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-muted/60 dark:bg-zinc-900 border border-border/50 dark:border-zinc-800 text-foreground flex items-center justify-center mb-3 group-hover:scale-105 group-hover:border-foreground/40 transition-all">
                  <UploadCloud className="w-7 h-7" />
                </div>
                <p className="font-semibold text-base text-foreground mb-1">
                  {emptyStateTitle || (
                    <>
                      Drag &amp; drop documents here, or{' '}
                      <span className="text-foreground underline underline-offset-4 decoration-muted-foreground/60 hover:decoration-foreground font-semibold transition-colors cursor-pointer">
                        browse
                      </span>
                    </>
                  )}
                </p>
                <p className="text-xs text-muted-foreground max-w-md">
                  {emptyStateDescription || `Supported formats: PDF, DOCX, XLSX, PNG, JPG, ZIP (Max ${maxSizeLabel} per file)`}
                </p>
              </div>
            )}
          </div>
        ) : (
          /* Populated State */
          <div className="space-y-4">
            {/* Compact Drag & Drop Strip above existing files */}
            {canUpload && (
              <div
                onClick={openPicker}
                className={cn(
                  'cursor-pointer border-2 border-dashed rounded-xl p-3.5 flex items-center justify-center gap-3 transition-all duration-200 group select-none',
                  isDragging
                    ? 'border-foreground/80 dark:border-zinc-300 bg-muted/40 dark:bg-zinc-900/60'
                    : 'border-border/60 bg-muted/10 dark:bg-zinc-950/40 hover:border-foreground/60 hover:bg-muted/20'
                )}
              >
                {isUploading ? (
                  <div className="flex items-center gap-2 py-0.5">
                    <Loader2 className="w-4 h-4 animate-spin text-foreground" />
                    <span className="text-xs font-medium text-foreground">Uploading document(s)...</span>
                  </div>
                ) : (
                  <>
                    <div className="w-8 h-8 rounded-lg bg-muted/60 dark:bg-zinc-900 border border-border/50 dark:border-zinc-800 text-foreground flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <UploadCloud className="w-4 h-4" />
                    </div>
                    <div className="text-xs">
                      <span className="font-semibold text-foreground">Drag &amp; drop more documents here</span>
                      <span className="text-muted-foreground">
                        , or{' '}
                        <span className="text-foreground underline underline-offset-2 decoration-muted-foreground/60 hover:decoration-foreground font-medium transition-colors cursor-pointer">
                          browse files
                        </span>{' '}
                        (up to {maxSizeLabel})
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Existing Documents Grid */}
            <div className={cn('grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3', gridClassName)}>
              {documents.map((doc, idx) => (
                <DocumentCard
                  key={doc.id || idx}
                  document={doc}
                  index={idx}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onView={onView}
                  onDownload={onDownload}
                  onDelete={(d, i) => setDocumentToDelete({ doc: d, index: i })}
                  onEdit={onEdit}
                  onSaveEdit={onSaveEdit}
                  accept={accept}
                  maxSizeBytes={maxSizeBytes}
                  maxSizeLabel={maxSizeLabel}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Controlled Delete Document Modal */}
      {canDelete && onDelete && (
        <ConfirmModal
          isOpen={!!documentToDelete}
          open={!!documentToDelete}
          title="Delete Document"
          description={
            documentToDelete
              ? `Are you sure you want to delete "${documentToDelete.doc.name}"? This action cannot be undone.`
              : 'Are you sure you want to delete this document? This action cannot be undone.'
          }
          confirmText="Delete"
          variant="destructive"
          isLoading={isDeleting}
          onClose={() => {
            if (!isDeleting) setDocumentToDelete(null)
          }}
          onCancel={() => {
            if (!isDeleting) setDocumentToDelete(null)
          }}
          onConfirm={async () => {
            if (!documentToDelete || !onDelete) return
            setIsDeleting(true)
            try {
              await onDelete(documentToDelete.doc, documentToDelete.index)
              setDocumentToDelete(null)
            } finally {
              setIsDeleting(false)
            }
          }}
        />
      )}
    </div>
  )
}
