'use client'

import React, { useRef, useState, useEffect } from 'react'
import {
  FileText,
  File as FileIcon,
  FileImage,
  FileSpreadsheet,
  FileArchive,
  FileCode,
  Download,
  Trash2,
  Edit2,
  Check,
  X,
  UploadCloud,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { format } from 'date-fns'
import { toast } from 'sonner'
import type { DocumentItem } from './DocumentUploadSection'

export interface DocumentCardProps {
  document: DocumentItem
  index: number
  canEdit?: boolean
  canDelete?: boolean
  onView?: (document: DocumentItem, index: number) => void
  onDownload?: (document: DocumentItem, index: number) => void
  onDelete?: (document: DocumentItem, index: number) => void
  onEdit?: (document: DocumentItem, index: number) => void
  onSaveEdit?: (
    document: DocumentItem,
    index: number,
    data: { name: string; file?: File }
  ) => Promise<void> | void
  accept?: string
  maxSizeBytes?: number
  maxSizeLabel?: string
  className?: string
}

export function formatBytes(bytes: number | string | undefined, decimals = 1): string {
  if (bytes === undefined || bytes === null || bytes === '') return ''
  if (typeof bytes === 'string') {
    if (/[a-zA-Z]/.test(bytes)) return bytes
    bytes = Number(bytes)
  }
  if (!+bytes) return '0 B'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`
}

export function getFileIcon(fileName: string, mimeType?: string) {
  const ext = fileName.includes('.') ? fileName.substring(fileName.lastIndexOf('.')).toLowerCase() : ''
  const mime = (mimeType || '').toLowerCase()

  if (mime.includes('image') || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(ext)) {
    return <FileImage className="w-4 h-4 text-blue-500" />
  }
  if (mime.includes('pdf') || ext === '.pdf') {
    return <FileText className="w-4 h-4 text-red-500" />
  }
  if (
    mime.includes('spreadsheet') ||
    mime.includes('csv') ||
    mime.includes('excel') ||
    ['.xls', '.xlsx', '.csv'].includes(ext)
  ) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
  }
  if (mime.includes('zip') || mime.includes('tar') || ['.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext)) {
    return <FileArchive className="w-4 h-4 text-amber-500" />
  }
  if (['.js', '.ts', '.tsx', '.jsx', '.json', '.html', '.css', '.sql'].includes(ext)) {
    return <FileCode className="w-4 h-4 text-purple-500" />
  }
  return <FileIcon className="w-4 h-4 text-muted-foreground" />
}

export function DocumentCard({
  document: doc,
  index,
  canEdit = true,
  canDelete = true,
  onView,
  onDownload,
  onDelete,
  onEdit,
  onSaveEdit,
  accept = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip',
  maxSizeBytes = 5 * 1024 * 1024,
  maxSizeLabel = '5MB',
  className,
}: DocumentCardProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [replacementFile, setReplacementFile] = useState<File | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uniqueInputId = `replace-file-${doc.id || index}`

  const displayName = doc.name || (typeof doc === 'string' ? doc : 'Document')
  const extMatch = displayName.lastIndexOf('.') !== -1 ? displayName.substring(displayName.lastIndexOf('.') + 1).toUpperCase() : ''
  const cleanName = displayName.includes('.') ? displayName.substring(0, displayName.lastIndexOf('.')) : displayName
  const formattedSize = formatBytes(doc.size)
  const formattedDate = (() => {
    if (!doc.created_at) return null
    try {
      const d = new Date(doc.created_at)
      return isNaN(d.getTime()) ? null : format(d, 'dd MMM yyyy')
    } catch {
      return null
    }
  })()

  const uploaderName =
    typeof doc.uploaded_by === 'object' && doc.uploaded_by?.name
      ? doc.uploaded_by.name
      : typeof doc.uploaded_by === 'string'
      ? doc.uploaded_by
      : null

  const uploaderAvatar =
    typeof doc.uploaded_by === 'object' && doc.uploaded_by?.avatar ? doc.uploaded_by.avatar : null

  useEffect(() => {
    if (isEditing) {
      setEditName(displayName)
      setReplacementFile(null)
    }
  }, [isEditing, displayName])

  const handleStartEdit = () => {
    if (onSaveEdit) {
      setIsEditing(true)
      setEditName(displayName)
      setReplacementFile(null)
    } else if (onEdit) {
      onEdit(doc, index)
    }
  }

  const handleCancel = () => {
    setIsEditing(false)
    setEditName(displayName)
    setReplacementFile(null)
  }

  const handleReplacementFileChange = (file: File) => {
    const dangerousExtensions = ['.exe', '.bat', '.cmd', '.sh', '.ps1']
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase()

    if (dangerousExtensions.includes(ext)) {
      toast.error(`"${file.name}" cannot be uploaded because executable files are not allowed.`)
      return
    }

    if (maxSizeBytes && file.size > maxSizeBytes) {
      toast.error(`"${file.name}" exceeds the ${maxSizeLabel} file size limit.`)
      return
    }

    setReplacementFile(file)
    setEditName(file.name)
    toast.info(`Selected replacement: "${file.name}"`)
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      handleReplacementFileChange(file)
    }
    e.target.value = ''
  }

  const handleSave = async () => {
    const trimmed = editName.trim()
    if (!trimmed) {
      toast.error('Document name cannot be empty.')
      return
    }

    if (!onSaveEdit) return

    // Preserve original extension if user omitted it
    const originalExt = displayName.includes('.') ? displayName.substring(displayName.lastIndexOf('.')) : ''
    let finalName = trimmed
    if (replacementFile) {
      const replExt = replacementFile.name.includes('.')
        ? replacementFile.name.substring(replacementFile.name.lastIndexOf('.'))
        : ''
      if (!finalName.includes('.') && replExt) {
        finalName += replExt
      }
    } else if (originalExt && !finalName.includes('.')) {
      finalName += originalExt
    }

    setIsSaving(true)
    try {
      await onSaveEdit(doc, index, {
        name: finalName,
        file: replacementFile || undefined,
      })
      setIsEditing(false)
      setReplacementFile(null)
    } catch (err: any) {
      // Error handled by caller or toast
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSave()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleCancel()
    }
  }

  // --- Inline Edit Mode on Card ---
  if (isEditing) {
    return (
      <div
        className={cn(
          'p-3.5 border border-primary/60 ring-1 ring-primary/20 rounded-xl bg-card shadow-xs flex flex-col gap-2.5 transition-all',
          className
        )}
      >
        {/* Top: Icon + Document Name Input */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-muted/60 dark:bg-zinc-900 border border-border/50 text-foreground flex items-center justify-center shrink-0">
            {getFileIcon(replacementFile ? replacementFile.name : editName || displayName, doc.type)}
          </div>
          <div className="flex-1 min-w-0">
            <Input
              autoFocus
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Document name"
              disabled={isSaving}
              className="h-8 text-xs font-medium bg-background border-border focus-visible:ring-1 focus-visible:ring-primary"
            />
          </div>
        </div>

        {/* Replacement file input */}
        <input
          id={uniqueInputId}
          type="file"
          ref={fileInputRef}
          accept={accept}
          className="sr-only"
          onChange={handleFileInputChange}
          disabled={isSaving}
        />

        {/* Bottom row: Replace file chip/trigger + Save/Cancel buttons */}
        <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap sm:flex-nowrap">
          {replacementFile ? (
            <div className="flex items-center gap-1.5 min-w-0 text-[11px] bg-secondary/80 border border-primary/40 px-2 py-0.5 rounded-md truncate max-w-[220px]">
              <UploadCloud className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="truncate text-foreground font-medium">{replacementFile.name}</span>
              <span className="text-muted-foreground shrink-0 text-[10px]">({formatBytes(replacementFile.size)})</span>
              <button
                type="button"
                onClick={() => {
                  setReplacementFile(null)
                  setEditName(displayName)
                }}
                disabled={isSaving}
                className="text-muted-foreground hover:text-destructive shrink-0 ml-1 cursor-pointer"
                title="Remove replacement file"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <label
              htmlFor={uniqueInputId}
              className={cn(
                "text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors cursor-pointer py-1 px-1.5 rounded-md hover:bg-secondary/60 font-medium select-none",
                isSaving && "pointer-events-none opacity-50"
              )}
            >
              <UploadCloud className="w-3.5 h-3.5 text-primary/80" />
              <span>Replace file (optional)</span>
            </label>
          )}

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSaving}
              onClick={handleCancel}
              className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSaving}
              onClick={handleSave}
              className="h-7 px-3 text-xs font-semibold gap-1.5 cursor-pointer shadow-2xs"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // --- Normal Card Mode ---
  return (
    <div
      className={cn(
        'flex items-center justify-between p-3.5 border border-border/40 rounded-xl bg-card/60 hover:bg-card transition-colors group',
        className
      )}
    >
      <div className="flex items-center gap-3 overflow-hidden min-w-0 flex-1 mr-2">
        <div
          className={cn(
            'w-9 h-9 rounded-lg bg-muted/60 dark:bg-zinc-900 border border-border/50 dark:border-zinc-800 text-foreground flex items-center justify-center shrink-0',
            onView && 'cursor-pointer hover:border-primary/50 transition-colors'
          )}
          onClick={
            onView
              ? (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onView(doc, index)
                }
              : undefined
          }
          title={onView ? `View ${displayName}` : undefined}
        >
          {getFileIcon(displayName, doc.type)}
        </div>
        <div className="overflow-hidden min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                'text-sm font-semibold truncate text-foreground group-hover:text-primary transition-colors',
                onView && 'cursor-pointer hover:underline underline-offset-2'
              )}
              title={displayName}
              onClick={
                onView
                  ? (e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      onView(doc, index)
                    }
                  : undefined
              }
            >
              {cleanName}
            </span>
            {extMatch && (
              <Badge
                variant="outline"
                className="text-[9px] px-1.5 py-0 h-4 bg-muted/40 font-mono shrink-0 font-medium"
              >
                {extMatch}
              </Badge>
            )}
          </div>

          {/* Metadata subline: size, date, uploader */}
          {(formattedSize || formattedDate || uploaderName) && (
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 truncate">
              {formattedSize && <span>{formattedSize}</span>}
              {formattedSize && formattedDate && <span className="opacity-60">•</span>}
              {formattedDate && <span>{formattedDate}</span>}
              {uploaderName && (
                <>
                  {(formattedSize || formattedDate) && <span className="opacity-60">•</span>}
                  <div className="inline-flex items-center gap-1 max-w-[120px] truncate">
                    {uploaderAvatar && (
                      <Avatar className="h-3.5 w-3.5 shrink-0 border border-border/40">
                        <AvatarImage src={uploaderAvatar} />
                        <AvatarFallback className="text-[7px]">
                          {uploaderName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    )}
                    <span className="truncate">{uploaderName}</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-1 shrink-0">
        {canEdit && (onSaveEdit || onEdit) && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              handleStartEdit()
            }}
            title="Edit Document"
          >
            <Edit2 className="w-4 h-4" />
          </Button>
        )}

        {onDownload && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/50 cursor-pointer"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onDownload(doc, index)
            }}
            title="Download Document"
          >
            <Download className="w-4 h-4" />
          </Button>
        )}

        {canDelete && onDelete && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-red-700 dark:text-red-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
            title="Delete Document"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onDelete(doc, index)
            }}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  )
}

