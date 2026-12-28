'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Upload, FileSpreadsheet, Loader2, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { validateClientFile } from '@/lib/security/file-upload-constants'
import {
  SALES_REQUIREMENTS,
  SALES_SOURCES,
  SALES_STATUSES,
  type SalesRequirement,
  type SalesSource,
  type SalesStatus,
} from '@/types/sales'
import { bulkImportSalesLeadsAction, type BulkImportLeadRow } from '@/lib/actions/sales'

interface ImportLeadsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

type ColumnField =
  | 'name'
  | 'business_name'
  | 'contact_no'
  | 'email'
  | 'whatsapp_no'
  | 'location'
  | 'requirements'
  | 'extra_details'
  | 'linkedin_url'
  | 'source'
  | 'status'
  | 'next_follow_up_date'

const FIELD_LABELS: Record<ColumnField, string> = {
  name: 'Lead Name *',
  business_name: 'Business Name',
  contact_no: 'Contact No',
  email: 'Email',
  whatsapp_no: 'WhatsApp No',
  location: 'Location *',
  requirements: 'Requirements',
  extra_details: 'Extra Details',
  linkedin_url: 'LinkedIn URL',
  source: 'Source',
  status: 'Status',
  next_follow_up_date: 'Next Follow-Up (YYYY-MM-DD)',
}

function autoMapHeader(headers: string[]): Partial<Record<ColumnField, string>> {
  const mapping: Partial<Record<ColumnField, string>> = {}
  for (const h of headers) {
    const low = h.toLowerCase().trim()
    if (!mapping.name && (low === 'name' || low.includes('lead name') || low.includes('contact person'))) {
      mapping.name = h
    } else if (!mapping.business_name && (low.includes('business') || low.includes('company'))) {
      mapping.business_name = h
    } else if (!mapping.contact_no && (low.includes('phone') || low.includes('contact') || low.includes('mobile'))) {
      mapping.contact_no = h
    } else if (!mapping.email && low.includes('email')) {
      mapping.email = h
    } else if (!mapping.whatsapp_no && low.includes('whatsapp')) {
      mapping.whatsapp_no = h
    } else if (!mapping.location && (low.includes('location') || low.includes('city') || low.includes('country'))) {
      mapping.location = h
    } else if (!mapping.requirements && (low.includes('requirement') || low.includes('service'))) {
      mapping.requirements = h
    } else if (!mapping.extra_details && (low.includes('detail') || low.includes('note') || low.includes('remark'))) {
      mapping.extra_details = h
    } else if (!mapping.linkedin_url && low.includes('linkedin')) {
      mapping.linkedin_url = h
    } else if (!mapping.source && low.includes('source')) {
      mapping.source = h
    } else if (!mapping.status && low.includes('status')) {
      mapping.status = h
    } else if (!mapping.next_follow_up_date && (low.includes('follow') || low.includes('next'))) {
      mapping.next_follow_up_date = h
    }
  }
  return mapping
}

function parseRequirements(raw: string): SalesRequirement[] {
  if (!raw) return ['Other']
  const parts = raw
    .split(/[,;|/]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)

  const matched: SalesRequirement[] = []
  for (const p of parts) {
    const found = SALES_REQUIREMENTS.find((r) => r.toLowerCase() === p || r.toLowerCase().includes(p))
    if (found && !matched.includes(found)) {
      matched.push(found)
    }
  }
  return matched.length > 0 ? matched : ['Other']
}

export function ImportLeadsModal({ open, onOpenChange, onSuccess }: ImportLeadsModalProps) {
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([])
  const [mapping, setMapping] = useState<Partial<Record<ColumnField, string>>>({})
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<{
    importedCount: number
    skippedDuplicates: number
    errors: string[]
  } | null>(null)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const check = validateClientFile(file, {
      profile: 'BANK_STATEMENT',
      allowedExtensions: ['.xlsx', '.xls', '.csv'],
      maxSizeBytes: 10 * 1024 * 1024,
    })
    if (!check.valid) {
      toast.error(check.error)
      e.target.value = ''
      return
    }
    setResult(null)
    setFileName(file.name)

    try {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const firstSheet = workbook.SheetNames[0]
      if (!firstSheet) {
        toast.error('No sheets found in file')
        return
      }
      const sheet = workbook.Sheets[firstSheet]
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
      if (rows.length === 0) {
        toast.error('The uploaded sheet has no data rows')
        return
      }
      const cols = Object.keys(rows[0])
      setHeaders(cols)
      setRawRows(rows)
      setMapping(autoMapHeader(cols))
    } catch {
      toast.error('Failed to parse spreadsheet. Please upload a valid .xlsx or .csv file.')
    }
  }

  const handleImport = async () => {
    if (!mapping.name) {
      toast.error('Please map the Lead Name column.')
      return
    }
    if (!mapping.contact_no && !mapping.email) {
      toast.error('Please map at least Contact No or Email.')
      return
    }

    setImporting(true)
    try {
      const payload: BulkImportLeadRow[] = rawRows.map((row) => {
        const getVal = (field: ColumnField) => {
          const col = mapping[field]
          return col ? String(row[col] ?? '').trim() : ''
        }

        const rawSource = getVal('source')
        const matchedSource = SALES_SOURCES.find(
          (s) => s.toLowerCase() === rawSource.toLowerCase()
        )
        const rawStatus = getVal('status')
        const matchedStatus = SALES_STATUSES.find(
          (s) => s.toLowerCase() === rawStatus.toLowerCase()
        )
        const rawFollowUp = getVal('next_follow_up_date')
        const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawFollowUp) ? rawFollowUp : null

        return {
          name: getVal('name'),
          business_name: getVal('business_name') || null,
          contact_no: getVal('contact_no') || null,
          email: getVal('email') || null,
          whatsapp_no: getVal('whatsapp_no') || null,
          location: getVal('location') || 'Unknown',
          requirements: parseRequirements(getVal('requirements')),
          extra_details: getVal('extra_details') || null,
          linkedin_url: getVal('linkedin_url') || null,
          source: matchedSource || 'Other',
          status: matchedStatus || 'New',
          next_follow_up_date: validDate,
          skip_if_duplicate: skipDuplicates,
        }
      })

      const res = await bulkImportSalesLeadsAction(payload)
      if (!res.success && res.error) {
        toast.error(res.error)
        return
      }

      setResult({
        importedCount: res.importedCount,
        skippedDuplicates: res.skippedDuplicates,
        errors: res.errors,
      })

      toast.success(`Imported ${res.importedCount} lead(s)`)
      onSuccess?.()
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] p-0 sm:p-0 overflow-hidden flex flex-col gap-0">
        <DialogHeader className="static px-5 sm:px-6 pt-5 pb-3.5 border-b border-border/60 bg-popover shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Import Leads from Google Sheet (.xlsx / .csv)
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          <div className="border border-dashed border-border rounded-xl p-4 text-center space-y-2 bg-muted/20">
            <Upload className="h-6 w-6 mx-auto text-muted-foreground" />
            <div className="text-sm font-medium">
              {fileName ? fileName : 'Choose an .xlsx or .csv file'}
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-primary file:text-primary-foreground file:text-xs file:font-medium cursor-pointer"
            />
            {rawRows.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Detected {rawRows.length} rows and {headers.length} columns.
              </p>
            )}
          </div>

          {headers.length > 0 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(Object.keys(FIELD_LABELS) as ColumnField[]).map((field) => (
                  <div key={field} className="space-y-1">
                    <Label className="text-xs">{FIELD_LABELS[field]}</Label>
                    <Select
                      value={mapping[field] || '__skip__'}
                      onValueChange={(val) =>
                        setMapping((prev) => ({
                          ...prev,
                          [field]: val === '__skip__' || !val ? undefined : val,
                        }))
                      }
                    >
                      <SelectTrigger size="sm" className="w-full h-8 text-xs">
                        <SelectValue>{mapping[field] || '-- Skip / Not mapped --'}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__skip__">-- Skip / Not mapped --</SelectItem>
                        {headers.map((h) => (
                          <SelectItem key={h} value={h}>
                            {h}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <Checkbox
                  checked={skipDuplicates}
                  onCheckedChange={(v) => setSkipDuplicates(Boolean(v))}
                />
                <span>Skip rows that match an existing lead by Email or Phone</span>
              </label>
            </>
          )}

          {result && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Import Summary
              </div>
              <p>Imported: <strong>{result.importedCount}</strong></p>
              <p>Skipped Duplicates: <strong>{result.skippedDuplicates}</strong></p>
              {result.errors.length > 0 && (
                <div className="text-rose-600 dark:text-rose-400 pt-1 max-h-24 overflow-y-auto">
                  {result.errors.map((err, idx) => (
                    <p key={idx}>{err}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="static mx-0 sm:mx-0 mb-0 sm:mb-0 mt-0 sm:mt-0 px-5 sm:px-6 py-3.5 border-t border-border/60 bg-muted/30 flex-row justify-center sm:justify-center gap-3 shrink-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="button"
            disabled={importing || rawRows.length === 0}
            onClick={handleImport}
          >
            {importing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Import {rawRows.length > 0 ? `${rawRows.length} Rows` : 'Leads'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
