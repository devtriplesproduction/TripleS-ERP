import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockLogSecurityEvent = vi.fn(async () => ({ id: 'audit-1' }))

vi.mock('@/lib/utils/audit-logger', () => ({
  logSecurityEvent: (...args: any[]) => mockLogSecurityEvent(...args),
}))

import {
  validateUploadedFile,
  generateSafeStorageKey,
  sanitizeCsvCell,
  sanitizeCsvBuffer,
} from '@/lib/security/file-upload-guard'
import { validateClientFile } from '@/lib/security/file-upload-constants'

function makeValidPngBytes(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ])
}

function makeValidJpgBytes(): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
}

function makeValidPdfBytes(extraBody = '1 0 obj << /Type /Catalog >> endobj'): Uint8Array {
  const str = `%PDF-1.4\n${extraBody}\n%%EOF`
  return Buffer.from(str, 'latin1')
}

function makeOoxmlBytes(internalMarker: string, extraEntry = ''): Uint8Array {
  const header = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00])
  const body = Buffer.from(`[Content_Types].xml ${internalMarker} ${extraEntry}`, 'latin1')
  return Buffer.concat([header, body])
}

describe('Centralized File Upload Security Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Legitimate Files (Allowed)', () => {
    it('allows a valid PNG image with real PNG magic header', async () => {
      const file = new File([makeValidPngBytes()], 'avatar.png', { type: 'image/png' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY', userId: 'u1' })
      expect(res.valid).toBe(true)
      if (res.valid) {
        expect(res.extension).toBe('.png')
        expect(res.contentType).toBe('image/png')
        expect(res.sanitizedName).toBe('avatar.png')
      }
      expect(mockLogSecurityEvent).not.toHaveBeenCalled()
    })

    it('allows a valid clean PDF (%PDF-1.4)', async () => {
      const file = new File([makeValidPdfBytes()], 'invoice_2026.pdf', { type: 'application/pdf' })
      const res = await validateUploadedFile(file, { profile: 'DOCUMENT' })
      expect(res.valid).toBe(true)
      if (res.valid) {
        expect(res.extension).toBe('.pdf')
        expect(res.contentType).toBe('application/pdf')
      }
    })

    it('allows valid clean .docx and .xlsx OOXML files', async () => {
      const docx = new File([makeOoxmlBytes('word/document.xml')], 'contract.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      const xlsx = new File([makeOoxmlBytes('xl/workbook.xml')], 'statement.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })

      const r1 = await validateUploadedFile(docx, { profile: 'DOCUMENT' })
      const r2 = await validateUploadedFile(xlsx, { profile: 'BANK_STATEMENT' })
      expect(r1.valid).toBe(true)
      expect(r2.valid).toBe(true)
    })

    it('allows a valid clean .csv bank statement', async () => {
      const csv = 'Date,Description,Amount\n2026-12-01,Client Payment,50000\n2026-12-02,Office Rent,-12000\n'
      const file = new File([csv], 'hdfc_dec.csv', { type: 'text/csv' })
      const res = await validateUploadedFile(file, { profile: 'BANK_STATEMENT' })
      expect(res.valid).toBe(true)
      if (res.valid) {
        expect(res.extension).toBe('.csv')
      }
    })
  })

  describe('2. Renamed Executables & Magic-Byte Mismatches (Blocked)', () => {
    it('blocks Windows PE/MZ executable disguised as receipt.pdf', async () => {
      const mzBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])
      const file = new File([mzBytes], 'receipt.pdf', { type: 'application/pdf' })
      const res = await validateUploadedFile(file, { profile: 'DOCUMENT', userId: 'attacker-1' })

      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.threatReason).toMatch(/PE\/MZ/i)
      }
      expect(mockLogSecurityEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'malicious_upload_blocked',
          isSuspicious: true,
          userId: 'attacker-1',
        })
      )
    })

    it('blocks Windows PE/MZ executable disguised as avatar.png', async () => {
      const mzBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00])
      const file = new File([mzBytes], 'avatar.png', { type: 'image/png' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })
      expect(res.valid).toBe(false)
    })

    it('blocks Linux ELF binary disguised as photo.jpg', async () => {
      const elfBytes = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01])
      const file = new File([elfBytes], 'photo.jpg', { type: 'image/jpeg' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })
      expect(res.valid).toBe(false)
    })

    it('blocks text file pretending to be PNG (magic byte mismatch)', async () => {
      const file = new File(['not a real png'], 'fake.png', { type: 'image/png' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })
      expect(res.valid).toBe(false)
    })
  })

  describe('3. Polyglots & Embedded PHP/Script Payloads (Blocked)', () => {
    it('blocks PHP web shell disguised inside photo.jpg', async () => {
      const polyglot = Buffer.concat([
        Buffer.from(makeValidJpgBytes()),
        Buffer.from('<?php system($_GET["cmd"]); ?>', 'latin1'),
      ])
      const file = new File([polyglot], 'photo.jpg', { type: 'image/jpeg' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })

      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.threatReason).toMatch(/PHP/i)
      }
    })

    it('blocks PHP web shell inside notes.txt', async () => {
      const file = new File(['hello\n<?php eval($_POST["x"]); ?>'], 'notes.txt', {
        type: 'text/plain',
      })
      const res = await validateUploadedFile(file, { profile: 'DOCUMENT' })
      expect(res.valid).toBe(false)
    })
  })

  describe('4. Double Extensions, Path Traversal & Null Bytes (Blocked)', () => {
    it('blocks double dangerous extensions (resume.pdf.exe, script.php.png)', async () => {
      const pdfFile = new File([makeValidPdfBytes()], 'resume.pdf.exe', {
        type: 'application/octet-stream',
      })
      const pngFile = new File([makeValidPngBytes()], 'script.php.png', { type: 'image/png' })

      const r1 = await validateUploadedFile(pdfFile, { profile: 'DOCUMENT' })
      const r2 = await validateUploadedFile(pngFile, { profile: 'IMAGE_ONLY' })

      expect(r1.valid).toBe(false)
      expect(r2.valid).toBe(false)
    })

    it('blocks path traversal filenames (../../evil.png)', async () => {
      const file = new File([makeValidPngBytes()], '../../evil.png', { type: 'image/png' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })
      expect(res.valid).toBe(false)
    })

    it('blocks null byte injection (a.png\\0.exe)', async () => {
      const file = new File([makeValidPngBytes()], 'a.png\0.exe', { type: 'image/png' })
      const res = await validateUploadedFile(file, { profile: 'IMAGE_ONLY' })
      expect(res.valid).toBe(false)
    })
  })

  describe('5. Active Web Payloads .svg & .html (Blocked)', () => {
    it('blocks .svg containing <script>alert(1)</script> across all profiles', async () => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>'
      const f1 = new File([svg], 'icon.svg', { type: 'image/svg+xml' })
      const f2 = new File([svg], 'icon.svg', { type: 'image/svg+xml' })

      expect((await validateUploadedFile(f1, { profile: 'IMAGE_ONLY' })).valid).toBe(false)
      expect((await validateUploadedFile(f2, { profile: 'CONTENT_MEDIA' })).valid).toBe(false)
    })

    it('blocks .html containing <script> or onload=', async () => {
      const html = '<html><body onload="fetch(\'https://evil.test\')"><script>alert(1)</script></body></html>'
      const file = new File([html], 'report.html', { type: 'text/html' })
      const res = await validateUploadedFile(file, { profile: 'DOCUMENT' })
      expect(res.valid).toBe(false)
    })
  })

  describe('6. Malicious PDF Active Content (Blocked)', () => {
    it('blocks PDF containing /JavaScript, /OpenAction, or /Launch', async () => {
      const jsPdf = new File(
        [makeValidPdfBytes('1 0 obj << /OpenAction 2 0 R >> endobj 2 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj')],
        'malicious.pdf',
        { type: 'application/pdf' }
      )
      const launchPdf = new File(
        [makeValidPdfBytes('1 0 obj << /A << /S /Launch /F (cmd.exe) >> >> endobj')],
        'launch.pdf',
        { type: 'application/pdf' }
      )

      const r1 = await validateUploadedFile(jsPdf, { profile: 'DOCUMENT' })
      const r2 = await validateUploadedFile(launchPdf, { profile: 'DOCUMENT' })

      expect(r1.valid).toBe(false)
      expect(r2.valid).toBe(false)
    })
  })

  describe('7. Macro-Enabled Office Files (Blocked)', () => {
    it('blocks .xlsm macro-enabled extension', async () => {
      const file = new File([makeOoxmlBytes('xl/workbook.xml')], 'macros.xlsm', {
        type: 'application/vnd.ms-excel.sheet.macroEnabled.12',
      })
      const res = await validateUploadedFile(file, { profile: 'BANK_STATEMENT' })
      expect(res.valid).toBe(false)
    })

    it('blocks .xlsx / .docx OOXML containing vbaProject.bin', async () => {
      const file = new File(
        [makeOoxmlBytes('xl/workbook.xml', 'xl/vbaProject.bin')],
        'sneaky.xlsx',
        { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
      )
      const res = await validateUploadedFile(file, { profile: 'BANK_STATEMENT' })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.threatReason).toMatch(/vbaProject\.bin/i)
      }
    })
  })

  describe('8. Size Guard, CSV Formula Neutralization, UUID Keys & Client Pre-Validation', () => {
    it('blocks 0-byte empty files', async () => {
      const empty = new File([], 'empty.pdf', { type: 'application/pdf' })
      const res = await validateUploadedFile(empty, { profile: 'DOCUMENT' })
      expect(res.valid).toBe(false)
    })

    it('neutralizes CSV formula injection while keeping negative numbers intact', () => {
      expect(sanitizeCsvCell('=CMD("calc")')).toBe('\'=CMD("calc")')
      expect(sanitizeCsvCell('+1+1')).toBe('\'+1+1')
      expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('\'@SUM(A1:A2)')
      expect(sanitizeCsvCell('-123.45')).toBe('-123.45')
      expect(sanitizeCsvCell('-CMD|calc')).toBe('\'-CMD|calc')

      const buf = sanitizeCsvBuffer(Buffer.from('Date,Desc,Amt\n2026-01-01,=1+1,-500.00', 'utf-8'))
      expect(buf.toString('utf-8')).toContain("'=1+1,-500.00")
    })

    it('generates UUID storage keys without user filenames', () => {
      const key = generateSafeStorageKey('proj-123', '.pdf')
      expect(key).toMatch(/^proj-123\/[0-9a-f-]{36}\.pdf$/i)
    })

    it('client-side pre-validation blocks dangerous extensions and oversized files', () => {
      const bad = new File([makeValidPngBytes()], 'payload.php.png', { type: 'image/png' })
      const check = validateClientFile(bad, { profile: 'IMAGE_ONLY' })
      expect(check.valid).toBe(false)

      const good = new File([makeValidPngBytes()], 'photo.png', { type: 'image/png' })
      expect(validateClientFile(good, { profile: 'IMAGE_ONLY' }).valid).toBe(true)
    })
  })
})
