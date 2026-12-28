'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  FileText,
  FileImage,
  FileSpreadsheet,
  FileCode,
  File as FileIcon,
  Download,
  ExternalLink,
  Loader2,
  AlertCircle,
  Search,
  X,
  Table as TableIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { DocumentItem } from '@/components/documents/DocumentUploadSection'

export interface DocumentPreviewModalProps {
  isOpen: boolean
  onClose: () => void
  document: DocumentItem | null
  fileUrl: string | null
  isLoading?: boolean
  onDownload?: (document: DocumentItem) => void
}

type FileCategory = 'pdf' | 'image' | 'spreadsheet' | 'word' | 'code' | 'other'

interface SheetData {
  name: string
  rows: any[][]
}

function formatBytes(bytes: number | string | undefined, decimals = 1): string {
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

function getFileCategory(fileName: string, mimeType?: string): FileCategory {
  const ext = fileName.includes('.') ? fileName.substring(fileName.lastIndexOf('.')).toLowerCase() : ''
  const mime = (mimeType || '').toLowerCase()

  if (mime.includes('image') || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(ext)) {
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
  if (['.js', '.ts', '.tsx', '.jsx', '.json', '.html', '.css', '.txt', '.md', '.sql', '.yaml', '.yml'].includes(ext)) {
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

function getSafePreviewUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:') {
      return trimmed
    }
  } catch {
    return null
  }
  return null
}

function sanitizePreviewHtml(rawHtml: string): string {
  if (!rawHtml) return ''
  let clean = rawHtml
    .replace(/<(script|style|iframe|object|embed|svg|math|form|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math|form|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|xlink:href|action|formaction)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html):[^"']*\2/gi, ' $1="#"')
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(clean, 'text/html')
    const dangerous = doc.querySelectorAll('script,style,iframe,object,embed,svg,math,form,meta,link,base')
    dangerous.forEach((el) => el.remove())
    doc.body.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase()
        const val = attr.value.trim().toLowerCase()
        if (name.startsWith('on') || name === 'srcdoc') {
          el.removeAttribute(attr.name)
        } else if (
          (name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action') &&
          /^(javascript|vbscript|data\s*:\s*text\/html):/i.test(val.replace(/[\u0000-\u001F\s]+/g, ''))
        ) {
          el.setAttribute(attr.name, '#')
        }
      }
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank')
        el.setAttribute('rel', 'noopener noreferrer')
      }
    })
    clean = doc.body.innerHTML
  }
  return clean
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

export function DocumentPreviewModal({
  isOpen,
  onClose,
  document,
  fileUrl,
  isLoading = false,
  onDownload,
}: DocumentPreviewModalProps) {
  const safeFileUrl = useMemo(() => getSafePreviewUrl(fileUrl), [fileUrl])
  const displayName = document?.name || 'Document'
  const extMatch = displayName.lastIndexOf('.') !== -1
    ? displayName.substring(displayName.lastIndexOf('.') + 1).toUpperCase()
    : ''
  const category = getFileCategory(displayName, document?.type)
  const formattedSize = formatBytes(document?.size)

  // Preview parsing state
  const [sheets, setSheets] = useState<SheetData[]>([])
  const [activeSheetIndex, setActiveSheetIndex] = useState(0)
  const [wordHtml, setWordHtml] = useState<string | null>(null)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [parsingLoading, setParsingLoading] = useState(false)
  const [parsingError, setParsingError] = useState<string | null>(null)
  const [tableSearch, setTableSearch] = useState('')

  useEffect(() => {
    let isMounted = true

    async function parseDocument() {
      if (!isOpen || !safeFileUrl) return

      if (category === 'spreadsheet') {
        setParsingLoading(true)
        setParsingError(null)
        try {
          const XLSX = await import('xlsx')
          const res = await fetch(safeFileUrl)
          if (!res.ok) throw new Error('Failed to fetch spreadsheet file')
          const buf = await res.arrayBuffer()
          const wb = XLSX.read(buf, { type: 'array' })

          const parsed: SheetData[] = wb.SheetNames.map((name) => {
            const sheet = wb.Sheets[name]
            const rows = (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][]) || []
            return { name, rows }
          })

          if (isMounted) {
            setSheets(parsed)
            setActiveSheetIndex(0)
          }
        } catch (err: any) {
          if (isMounted) {
            setParsingError(err.message || 'Unable to parse spreadsheet')
          }
        } finally {
          if (isMounted) setParsingLoading(false)
        }
      } else if (category === 'word') {
        setParsingLoading(true)
        setParsingError(null)
        try {
          const mammothModule = await import('mammoth')
          const mammoth = mammothModule.default || mammothModule
          const res = await fetch(safeFileUrl)
          if (!res.ok) throw new Error('Failed to fetch Word document')
          const buf = await res.arrayBuffer()
          const result = await mammoth.convertToHtml({ arrayBuffer: buf })
          if (isMounted) {
            setWordHtml(sanitizePreviewHtml(result.value))
          }
        } catch (err: any) {
          if (isMounted) {
            setParsingError(err.message || 'Unable to parse Word document')
          }
        } finally {
          if (isMounted) setParsingLoading(false)
        }
      } else if (category === 'code') {
        setParsingLoading(true)
        setParsingError(null)
        try {
          const res = await fetch(safeFileUrl)
          if (!res.ok) throw new Error('Failed to fetch text file')
          const txt = await res.text()
          if (isMounted) {
            setTextContent(txt)
          }
        } catch (err: any) {
          if (isMounted) {
            setParsingError(err.message || 'Unable to load text file')
          }
        } finally {
          if (isMounted) setParsingLoading(false)
        }
      }
    }

    parseDocument()

    return () => {
      isMounted = false
    }
  }, [isOpen, safeFileUrl, category])

  // Active sheet
  const currentSheet = sheets[activeSheetIndex] || { name: '', rows: [] }

  const filteredRows = useMemo(() => {
    if (!currentSheet.rows || currentSheet.rows.length === 0) return []
    if (!tableSearch.trim()) return currentSheet.rows
    const q = tableSearch.toLowerCase().trim()
    return currentSheet.rows.filter((row, idx) => {
      if (idx === 0) return true
      return row.some((cell) => String(cell ?? '').toLowerCase().includes(q))
    })
  }, [currentSheet.rows, tableSearch])

  const maxCols = useMemo(() => {
    if (!currentSheet.rows || currentSheet.rows.length === 0) return 0
    return Math.max(...currentSheet.rows.map((r) => r.length))
  }, [currentSheet.rows])

  if (!document) return null

  const handleOpenExternal = () => {
    if (safeFileUrl) {
      window.open(safeFileUrl, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-5xl h-[88vh] max-h-[88vh] flex flex-col p-0 overflow-hidden bg-card border-border rounded-2xl shadow-2xl">
        {/* Modal Header */}
        <DialogHeader className="flex flex-row items-center justify-between px-5 py-3.5 border-b border-border/70 bg-muted/20 shrink-0">
          <div className="flex items-center gap-3 overflow-hidden min-w-0 pr-4">
            <div className="w-9 h-9 rounded-lg bg-background border border-border/60 flex items-center justify-center shrink-0">
              {getFileTypeIcon(category)}
            </div>
            <div className="overflow-hidden min-w-0">
              <DialogTitle className="text-sm font-semibold truncate text-foreground flex items-center gap-2">
                <span className="truncate" title={displayName}>
                  {displayName}
                </span>
                {extMatch && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-muted/40 font-mono shrink-0 font-medium">
                    {extMatch}
                  </Badge>
                )}
              </DialogTitle>
              {formattedSize && (
                <p className="text-[11px] text-muted-foreground mt-0.5">{formattedSize}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {safeFileUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenExternal}
                className="h-8 px-2.5 text-xs font-medium gap-1.5 cursor-pointer bg-background"
                title="Open in new browser tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Tab</span>
              </Button>
            )}

            {onDownload && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onDownload(document)}
                className="h-8 px-2.5 text-xs font-medium gap-1.5 cursor-pointer bg-background"
                title="Download document"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Modal Body / Preview Canvas */}
        <div className="flex-1 overflow-auto bg-muted/10 relative flex items-center justify-center p-2 sm:p-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center text-center p-8">
              <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
              <p className="text-sm font-medium text-foreground">Loading document preview...</p>
              <p className="text-xs text-muted-foreground mt-1">Please wait while the file is retrieved</p>
            </div>
          ) : !fileUrl ? (
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-sm">
              <AlertCircle className="w-10 h-10 text-destructive mb-3" />
              <p className="text-sm font-semibold text-foreground">Unable to load preview</p>
              <p className="text-xs text-muted-foreground mt-1 mb-4">
                The file URL could not be generated or has expired.
              </p>
              {onDownload && (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => onDownload(document)}
                  className="cursor-pointer text-xs"
                >
                  Download File
                </Button>
              )}
            </div>
          ) : category === 'spreadsheet' ? (
            parsingLoading ? (
              <div className="flex flex-col items-center justify-center text-center p-8">
                <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
                <p className="text-sm font-medium text-foreground">Parsing spreadsheet...</p>
              </div>
            ) : parsingError ? (
              <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-card border border-border/50 rounded-2xl shadow-sm">
                <AlertCircle className="w-10 h-10 text-destructive mb-3" />
                <p className="text-sm font-semibold text-foreground mb-1">Spreadsheet Preview Unavailable</p>
                <p className="text-xs text-muted-foreground mb-4">{parsingError}</p>
                {onDownload && (
                  <Button type="button" variant="default" size="sm" onClick={() => onDownload(document)} className="cursor-pointer text-xs">
                    <Download className="w-3.5 h-3.5 mr-1" /> Download File
                  </Button>
                )}
              </div>
            ) : (
              <div className="w-full h-full flex flex-col bg-card border border-border/70 rounded-xl overflow-hidden shadow-xs">
                {/* Spreadsheet Toolbar */}
                <div className="flex items-center justify-between gap-2.5 px-3 py-2 border-b border-border/60 bg-muted/30 shrink-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {sheets.map((sheet, idx) => (
                      <button
                        key={sheet.name || idx}
                        type="button"
                        onClick={() => setActiveSheetIndex(idx)}
                        className={cn(
                          "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer",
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

                  <div className="relative w-[180px] sm:w-[220px] shrink-0">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      type="text"
                      placeholder="Search..."
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      className="h-7 text-xs pl-7 pr-6 bg-background border-border"
                    />
                    {tableSearch && (
                      <button
                        type="button"
                        onClick={() => setTableSearch('')}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Table Data */}
                <div className="flex-1 overflow-auto bg-card relative">
                  <table className="w-full border-collapse text-left text-xs font-mono">
                    <thead>
                      <tr className="sticky top-0 z-20 bg-secondary/90 backdrop-blur-xs border-b border-border">
                        <th className="sticky left-0 z-30 bg-secondary px-2 py-1.5 text-center text-[10px] font-bold text-muted-foreground border-r border-border min-w-[38px] w-[38px] select-none">
                          #
                        </th>
                        {Array.from({ length: maxCols }).map((_, colIdx) => (
                          <th
                            key={colIdx}
                            className="px-2.5 py-1.5 font-bold text-foreground border-r border-border/60 text-[11px] min-w-[120px] max-w-[260px] truncate select-none"
                          >
                            {getColLabel(colIdx)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.slice(0, 1000).map((row, rowIdx) => {
                        const isHeader = rowIdx === 0
                        return (
                          <tr
                            key={rowIdx}
                            className={cn(
                              "border-b border-border/30 transition-colors hover:bg-muted/40",
                              isHeader ? "bg-muted/20 font-semibold text-foreground" : "even:bg-muted/10 text-foreground/90"
                            )}
                          >
                            <td className="sticky left-0 z-10 bg-secondary/70 backdrop-blur-xs px-2 py-1 text-center text-[10px] text-muted-foreground font-mono border-r border-border select-none">
                              {rowIdx + 1}
                            </td>
                            {Array.from({ length: maxCols }).map((_, colIdx) => {
                              const cell = row[colIdx]
                              const val = cell !== undefined && cell !== null ? String(cell) : ''
                              return (
                                <td
                                  key={colIdx}
                                  className="px-2.5 py-1 border-r border-border/30 text-xs truncate max-w-[280px]"
                                  title={val}
                                >
                                  {val || <span className="text-muted-foreground/20">—</span>}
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
            parsingLoading ? (
              <div className="flex flex-col items-center justify-center text-center p-8">
                <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
                <p className="text-sm font-medium text-foreground">Rendering Word preview...</p>
              </div>
            ) : (
              <div className="w-full h-full overflow-auto bg-card p-6 sm:p-10 rounded-xl border border-border/60">
                <div
                  className="max-w-3xl mx-auto prose dark:prose-invert text-foreground"
                  dangerouslySetInnerHTML={{ __html: wordHtml || '<p>Empty document</p>' }}
                />
              </div>
            )
          ) : category === 'code' ? (
            parsingLoading ? (
              <div className="flex flex-col items-center justify-center text-center p-8">
                <Loader2 className="w-8 h-8 animate-spin text-foreground mb-3" />
                <p className="text-sm font-medium text-foreground">Loading text preview...</p>
              </div>
            ) : (
              <div className="w-full h-full overflow-auto bg-zinc-950 text-zinc-100 rounded-xl border border-border/60 p-4 font-mono text-xs">
                <pre className="whitespace-pre-wrap break-words">{textContent || 'Empty file'}</pre>
              </div>
            )
          ) : category === 'image' && safeFileUrl ? (
            <div className="w-full h-full flex items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={safeFileUrl}
                alt={displayName}
                className="max-h-[calc(88vh-80px)] max-w-full object-contain rounded-lg shadow-sm"
              />
            </div>
          ) : category === 'pdf' && safeFileUrl ? (
            <iframe
              src={safeFileUrl}
              title={displayName}
              className="w-full h-full rounded-lg border border-border/60 bg-white"
            />
          ) : (
            /* Non-previewable format (ZIP, RAR, etc.) */
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-card border border-border/50 rounded-2xl shadow-sm">
              <div className="w-16 h-16 rounded-2xl bg-muted/60 dark:bg-zinc-900 border border-border/60 flex items-center justify-center mb-4 text-foreground">
                {getFileTypeIcon(category)}
              </div>
              <h4 className="text-base font-semibold text-foreground mb-1">{displayName}</h4>
              <p className="text-xs text-muted-foreground mb-5">
                Direct in-browser preview is not supported for <strong>.{extMatch || 'this'}</strong> files.
                Download the file to view it on your device.
              </p>
              <div className="flex items-center gap-3">
                {onDownload && (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => onDownload(document)}
                    className="cursor-pointer text-xs font-semibold gap-1.5 px-4"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download File
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenExternal}
                  className="cursor-pointer text-xs gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open via Browser
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
