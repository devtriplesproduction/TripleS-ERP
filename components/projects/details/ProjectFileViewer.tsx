'use client'

import React, { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import {
  ChevronLeft,
  FileText,
  FileImage,
  FileSpreadsheet,
  FileCode,
  File as FileIcon,
  Download,
  ExternalLink,
  Search,
  X,
  Loader2,
  AlertCircle,
  Table as TableIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import type { ProjectFileMetadata } from '@/lib/actions/project-files'
import { getProjectFileDownloadUrlAction } from '@/lib/actions/project-files'

interface ProjectFileViewerProps {
  projectId: string
  file: ProjectFileMetadata
  viewUrl: string
  projectName?: string
  projectIdDisplay?: string
}

type FileCategory = 'pdf' | 'image' | 'spreadsheet' | 'word' | 'code' | 'other'

interface SheetData {
  name: string
  rows: any[][]
}

function getFileCategory(fileName: string, mimeType?: string): FileCategory {
  const ext = fileName.includes('.') ? fileName.substring(fileName.lastIndexOf('.')).toLowerCase() : ''
  const mime = (mimeType || '').toLowerCase()

  if (mime.includes('image') || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif', '.bmp', '.ico'].includes(ext)) {
    return 'image'
  }
  if (mime.includes('pdf') || ext === '.pdf') {
    return 'pdf'
  }
  if (
    ['.xlsx', '.xls', '.csv', '.ods'].includes(ext) ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime.includes('csv')
  ) {
    return 'spreadsheet'
  }
  if (['.docx'].includes(ext) || mime.includes('wordprocessingml')) {
    return 'word'
  }
  if (['.js', '.ts', '.tsx', '.jsx', '.json', '.html', '.css', '.txt', '.md', '.sql', '.yaml', '.yml', '.xml', '.log'].includes(ext)) {
    return 'code'
  }
  return 'other'
}

function getFileTypeIcon(category: FileCategory) {
  switch (category) {
    case 'image':
      return <FileImage className="w-5 h-5 text-blue-500" />
    case 'pdf':
      return <FileText className="w-5 h-5 text-red-500" />
    case 'spreadsheet':
      return <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
    case 'word':
      return <FileText className="w-5 h-5 text-blue-600" />
    case 'code':
      return <FileCode className="w-5 h-5 text-purple-500" />
    default:
      return <FileIcon className="w-5 h-5 text-muted-foreground" />
  }
}

function getColLabel(index: number): string {
  let label = ''
  let num = index
  while (num >= 0) {
    label = String.fromCharCode(65 + (num % 26)) + label
    num = Math.floor(num / 26) - 1
  }
  return label
}

export function ProjectFileViewer({
  projectId,
  file,
  viewUrl,
}: ProjectFileViewerProps) {
  const displayName = file.file_name || 'Document'
  const extMatch = displayName.lastIndexOf('.') !== -1
    ? displayName.substring(displayName.lastIndexOf('.') + 1).toUpperCase()
    : ''
  const category = getFileCategory(displayName, file.mime_type)

  // Preview states
  const [sheets, setSheets] = useState<SheetData[]>([])
  const [activeSheetIndex, setActiveSheetIndex] = useState(0)
  const [wordHtml, setWordHtml] = useState<string | null>(null)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [tableSearch, setTableSearch] = useState('')

  // Load preview data when viewUrl or file changes
  useEffect(() => {
    let isMounted = true

    async function loadData() {
      if (!viewUrl) return

      if (category === 'spreadsheet') {
        setLoadingPreview(true)
        setPreviewError(null)
        try {
          const XLSX = await import('xlsx')
          const res = await fetch(viewUrl)
          if (!res.ok) throw new Error('Failed to retrieve spreadsheet')
          const buffer = await res.arrayBuffer()
          const workbook = XLSX.read(buffer, { type: 'array' })

          const parsed: SheetData[] = workbook.SheetNames.map((name) => {
            const sheet = workbook.Sheets[name]
            const rows = (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][]) || []
            return { name, rows }
          })

          if (isMounted) {
            setSheets(parsed)
            setActiveSheetIndex(0)
          }
        } catch (err: any) {
          if (isMounted) {
            setPreviewError(err.message || 'Unable to render spreadsheet')
          }
        } finally {
          if (isMounted) setLoadingPreview(false)
        }
      } else if (category === 'word') {
        setLoadingPreview(true)
        setPreviewError(null)
        try {
          const mammothModule = await import('mammoth')
          const mammoth = mammothModule.default || mammothModule
          const res = await fetch(viewUrl)
          if (!res.ok) throw new Error('Failed to retrieve Word document')
          const buffer = await res.arrayBuffer()
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
          if (isMounted) {
            setWordHtml(result.value)
          }
        } catch (err: any) {
          if (isMounted) {
            setPreviewError(err.message || 'Unable to parse Word document')
          }
        } finally {
          if (isMounted) setLoadingPreview(false)
        }
      } else if (category === 'code') {
        setLoadingPreview(true)
        setPreviewError(null)
        try {
          const res = await fetch(viewUrl)
          if (!res.ok) throw new Error('Failed to retrieve text content')
          const text = await res.text()
          if (isMounted) {
            setTextContent(text)
          }
        } catch (err: any) {
          if (isMounted) {
            setPreviewError(err.message || 'Unable to display text content')
          }
        } finally {
          if (isMounted) setLoadingPreview(false)
        }
      }
    }

    loadData()

    return () => {
      isMounted = false
    }
  }, [viewUrl, category])

  // Active sheet data
  const currentSheet = sheets[activeSheetIndex] || { name: '', rows: [] }

  // Filter rows by search term
  const filteredRows = useMemo(() => {
    if (!currentSheet.rows || currentSheet.rows.length === 0) return []
    if (!tableSearch.trim()) return currentSheet.rows
    const q = tableSearch.toLowerCase().trim()
    return currentSheet.rows.filter((row, idx) => {
      if (idx === 0) return true // always show headers
      return row.some((cell) => String(cell ?? '').toLowerCase().includes(q))
    })
  }, [currentSheet.rows, tableSearch])

  // Maximum column count across rows
  const maxCols = useMemo(() => {
    if (!currentSheet.rows || currentSheet.rows.length === 0) return 0
    return Math.max(...currentSheet.rows.map((r) => r.length))
  }, [currentSheet.rows])

  const handleDownload = async () => {
    if (!file.storage_path) {
      toast.error('File storage path missing')
      return
    }

    const toastId = toast.loading(`Preparing download for "${file.file_name}"...`)
    try {
      const res = await getProjectFileDownloadUrlAction(file.storage_path, projectId, {
        download: file.file_name,
      })
      if (!res.success || !res.data) {
        toast.dismiss(toastId)
        toast.error(res.error || 'Failed to generate download link')
        return
      }

      try {
        const response = await fetch(res.data)
        if (!response.ok) throw new Error('Download request failed')
        const blob = await response.blob()
        const blobUrl = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = blobUrl
        a.download = file.file_name
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500)
        toast.dismiss(toastId)
        toast.success(`Downloaded "${file.file_name}"`)
      } catch {
        const a = document.createElement('a')
        a.href = res.data
        a.download = file.file_name
        a.target = '_blank'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        toast.dismiss(toastId)
        toast.success(`Download started for "${file.file_name}"`)
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      toast.error(err.message || 'Failed to download file')
    }
  }

  const handleOpenExternal = () => {
    if (viewUrl) {
      window.open(viewUrl, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <div className="space-y-3">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1 py-1">
        {/* Back Navigation & Document Title */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={`/projects/${projectId}?tab=files`}
            className="flex items-center justify-center h-8 w-8 rounded-full border border-border bg-card hover:bg-secondary text-foreground transition-colors shadow-2xs shrink-0 cursor-pointer"
            title="Back to Project Files"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>

          <div className="flex items-center gap-2.5 min-w-0 overflow-hidden">
            <div className="p-1.5 rounded-md bg-secondary/50 border border-border/60 shrink-0">
              {getFileTypeIcon(category)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold text-foreground truncate max-w-[280px] sm:max-w-[420px]" title={displayName}>
                  {displayName}
                </h1>
                {extMatch && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-secondary font-mono shrink-0">
                    {extMatch}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownload}
            className="h-8 px-3 text-xs font-semibold gap-1.5 cursor-pointer bg-card border-border/80 hover:bg-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleOpenExternal}
            className="h-8 px-3 text-xs gap-1.5 cursor-pointer bg-card border-border/80 hover:bg-secondary"
            title="Open in new window"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">External</span>
          </Button>
        </div>
      </div>

      {/* Main Document View Canvas */}
      <div className="bg-card border border-border/70 rounded-2xl p-2 sm:p-3 min-h-[600px] shadow-xs flex items-center justify-center overflow-hidden">
        {/* SPREADSHEET VIEWER (.XLSX, .XLS, .CSV) */}
        {category === 'spreadsheet' ? (
          loadingPreview ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">Rendering spreadsheet preview...</p>
              <p className="text-xs text-muted-foreground mt-1">Parsing worksheet columns and rows</p>
            </div>
          ) : previewError ? (
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-muted/20 border border-border/50 rounded-2xl my-8">
              <AlertCircle className="w-10 h-10 text-destructive mb-3" />
              <h3 className="text-base font-semibold text-foreground mb-1">Spreadsheet Preview Unavailable</h3>
              <p className="text-xs text-muted-foreground mb-5">{previewError}</p>
              <div className="flex items-center gap-3">
                <Button type="button" variant="default" size="sm" onClick={handleDownload} className="text-xs gap-1.5 cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Download File
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleOpenExternal} className="text-xs gap-1.5 cursor-pointer">
                  <ExternalLink className="w-3.5 h-3.5" /> Open External
                </Button>
              </div>
            </div>
          ) : sheets.length === 0 || maxCols === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <FileSpreadsheet className="w-10 h-10 mb-2 opacity-50" />
              <p className="text-sm font-medium text-foreground">Worksheet is empty</p>
              <p className="text-xs text-muted-foreground mt-1">No data rows found in this spreadsheet</p>
            </div>
          ) : (
            <div className="w-full h-[calc(100vh-170px)] min-h-[550px] flex flex-col bg-background border border-border/60 rounded-xl overflow-hidden">
              {/* Spreadsheet Controls & Toolbar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 px-3.5 py-2 border-b border-border/60 bg-muted/30 shrink-0">
                {/* Sheet Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {sheets.map((sheet, idx) => (
                    <button
                      key={sheet.name || idx}
                      type="button"
                      onClick={() => setActiveSheetIndex(idx)}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer",
                        activeSheetIndex === idx
                          ? "glass-active font-semibold"
                          : "glass text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <TableIcon className="w-3 h-3" />
                      <span>{sheet.name || `Sheet ${idx + 1}`}</span>
                    </button>
                  ))}
                  <span className="text-[11px] text-muted-foreground font-mono ml-2 shrink-0">
                    {currentSheet.rows.length} rows · {maxCols} cols
                  </span>
                </div>

                {/* Search in Sheet */}
                <div className="relative w-full sm:w-[220px] shrink-0">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="Search in sheet..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    className="h-7.5 text-xs pl-8 pr-7 bg-background border-border"
                  />
                  {tableSearch && (
                    <button
                      type="button"
                      onClick={() => setTableSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Data Grid Table */}
              <div className="flex-1 overflow-auto bg-card relative">
                <table className="w-full border-collapse text-left text-xs font-mono">
                  <thead>
                    <tr className="sticky top-0 z-20 bg-secondary/80 backdrop-blur-xs border-b border-border shadow-2xs">
                      <th className="sticky left-0 z-30 bg-secondary px-2.5 py-1.5 text-center text-[10px] font-bold text-muted-foreground border-r border-border min-w-[42px] w-[42px] select-none">
                        #
                      </th>
                      {Array.from({ length: maxCols }).map((_, colIdx) => (
                        <th
                          key={colIdx}
                          className="px-3 py-1.5 font-bold text-foreground border-r border-border/60 text-[11px] min-w-[130px] max-w-[280px] truncate select-none"
                        >
                          {getColLabel(colIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.slice(0, 1000).map((row, rowIdx) => {
                      const isHeaderRow = rowIdx === 0
                      return (
                        <tr
                          key={rowIdx}
                          className={cn(
                            "border-b border-border/30 transition-colors hover:bg-muted/40",
                            isHeaderRow
                              ? "bg-muted/20 font-semibold text-foreground"
                              : "even:bg-muted/10 text-foreground/90"
                          )}
                        >
                          <td className="sticky left-0 z-10 bg-secondary/60 backdrop-blur-xs px-2 py-1.5 text-center text-[10px] text-muted-foreground font-mono border-r border-border select-none">
                            {rowIdx + 1}
                          </td>
                          {Array.from({ length: maxCols }).map((_, colIdx) => {
                            const cell = row[colIdx]
                            const val = cell !== undefined && cell !== null ? String(cell) : ''
                            return (
                              <td
                                key={colIdx}
                                className="px-3 py-1.5 border-r border-border/30 text-xs truncate max-w-[300px]"
                                title={val}
                              >
                                {val ? val : <span className="text-muted-foreground/20">—</span>}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : category === 'word' ? (
          /* WORD DOCUMENT VIEWER (.DOCX) */
          loadingPreview ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">Loading Word document preview...</p>
            </div>
          ) : previewError ? (
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-muted/20 border border-border/50 rounded-2xl my-8">
              <AlertCircle className="w-10 h-10 text-destructive mb-3" />
              <h3 className="text-base font-semibold text-foreground mb-1">Preview Unavailable</h3>
              <p className="text-xs text-muted-foreground mb-5">{previewError}</p>
              <div className="flex items-center gap-3">
                <Button type="button" variant="default" size="sm" onClick={handleDownload} className="text-xs gap-1.5 cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Download File
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleOpenExternal} className="text-xs gap-1.5 cursor-pointer">
                  <ExternalLink className="w-3.5 h-3.5" /> Open External
                </Button>
              </div>
            </div>
          ) : (
            <div className="w-full h-[calc(100vh-170px)] min-h-[550px] overflow-auto bg-muted/10 p-4 sm:p-8 flex justify-center rounded-xl border border-border/60">
              <div
                className="w-full max-w-3xl bg-card border border-border/70 rounded-xl p-8 sm:p-12 shadow-sm text-foreground prose dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: wordHtml || '<p>Empty document</p>' }}
              />
            </div>
          )
        ) : category === 'code' ? (
          /* CODE / TEXT VIEWER (.TXT, .JSON, .MD, .JS, etc.) */
          loadingPreview ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">Loading text preview...</p>
            </div>
          ) : (
            <div className="w-full h-[calc(100vh-170px)] min-h-[550px] overflow-auto bg-zinc-950 text-zinc-100 rounded-xl border border-border/60 p-4 sm:p-6 font-mono text-xs">
              <pre className="whitespace-pre-wrap break-words">{textContent || 'Empty file'}</pre>
            </div>
          )
        ) : category === 'pdf' ? (
          /* PDF VIEWER */
          <iframe
            src={viewUrl}
            title={displayName}
            className="w-full h-[calc(100vh-170px)] min-h-[600px] rounded-xl border border-border/50 bg-white shadow-inner"
          />
        ) : category === 'image' ? (
          /* IMAGE VIEWER */
          <div className="w-full h-[calc(100vh-170px)] min-h-[600px] flex items-center justify-center overflow-auto p-4 bg-muted/20 rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={viewUrl}
              alt={displayName}
              className="max-h-[calc(100vh-200px)] max-w-full object-contain rounded-lg shadow-md"
            />
          </div>
        ) : (
          /* Fallback for other formats (ZIP, RAR, etc.) */
          <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-muted/20 border border-border/50 rounded-2xl my-8">
            <div className="w-16 h-16 rounded-2xl bg-muted/60 dark:bg-zinc-900 border border-border/60 flex items-center justify-center mb-4 text-foreground">
              {getFileTypeIcon(category)}
            </div>
            <h3 className="text-base font-semibold text-foreground mb-1">{displayName}</h3>
            <p className="text-xs text-muted-foreground mb-5">
              Direct in-browser embedding is not supported for <strong>.{extMatch || 'this'}</strong> files.
              You can download this document or open it via your browser application.
            </p>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handleDownload}
                className="cursor-pointer text-xs font-semibold gap-1.5 px-4"
              >
                <Download className="w-3.5 h-3.5" />
                Download Document
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenExternal}
                className="cursor-pointer text-xs gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open External
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
