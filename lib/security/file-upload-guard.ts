/**
 * Centralized Server-Side Malicious File Upload Protection
 *
 * Performs 7 layers of defense-in-depth validation on actual ArrayBuffer bytes:
 * 1. Strict allowlist by upload context (deny by default) + hard-block dangerous extensions
 * 2. Filename sanitization, null-byte, path-traversal & double-extension blocking
 * 3. File size & empty-file guard (including declared vs actual byteLength check)
 * 4. Magic-byte / binary signature verification + executable header blocking
 * 5. Active payload & script inspection (polyglots, PHP/JS/HTML, PDF active triggers, OOXML macros)
 * 6. Security audit logging (malicious_upload_blocked)
 * 7. Safe UUID storage key generation & safe download headers
 */

import crypto from 'crypto'
import {
  DANGEROUS_EXTENSIONS,
  UPLOAD_PROFILES,
  UploadProfile,
  inspectFilename,
  sanitizeSafeFilename,
} from './file-upload-constants'
import { logSecurityEvent } from '@/lib/utils/audit-logger'

export {
  DANGEROUS_EXTENSIONS,
  UPLOAD_PROFILES,
  inspectFilename,
  sanitizeSafeFilename,
  type UploadProfile,
}

export interface ValidateUploadedFileOptions {
  profile: UploadProfile
  maxSizeBytes?: number
  allowedExtensions?: readonly string[]
  userId?: string | null
  employeeId?: string | null
  employeeIdNumber?: string | null
  employeeName?: string | null
  ipAddress?: string | null
  userAgent?: string | null
  context?: string
  skipAuditLog?: boolean
}

export interface ValidatedFileResult {
  valid: true
  buffer: Buffer
  sanitizedName: string
  extension: string
  contentType: string
  byteLength: number
}

export interface RejectedFileResult {
  valid: false
  error: string
  threatReason: string
}

export type FileValidationResult = ValidatedFileResult | RejectedFileResult

const EXTENSION_TO_CANONICAL_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
}

const COMPATIBLE_MIMES_BY_EXT: Record<string, ReadonlySet<string>> = {
  '.jpg': new Set(['image/jpeg', 'image/jpg', 'image/pjpeg']),
  '.jpeg': new Set(['image/jpeg', 'image/jpg', 'image/pjpeg']),
  '.png': new Set(['image/png', 'image/x-png']),
  '.webp': new Set(['image/webp']),
  '.gif': new Set(['image/gif']),
  '.pdf': new Set(['application/pdf', 'application/x-pdf']),
  '.doc': new Set(['application/msword', 'application/vnd.ms-word']),
  '.docx': new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip']),
  '.xls': new Set(['application/vnd.ms-excel', 'application/msexcel']),
  '.xlsx': new Set(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip']),
  '.csv': new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel']),
  '.txt': new Set(['text/plain']),
  '.mp4': new Set(['video/mp4']),
  '.mov': new Set(['video/quicktime', 'video/mp4']),
  '.webm': new Set(['video/webm']),
}

export const SAFE_DOWNLOAD_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'attachment',
} as const

export function getSafeSignedUrlOptions(filename?: string): { download: string } {
  return {
    download: sanitizeSafeFilename(filename || 'download'),
  }
}

export function generateSafeStorageKey(prefix: string, extension: string): string {
  const cleanExt = extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '')
  const uuid = crypto.randomUUID()
  return cleanPrefix ? `${cleanPrefix}/${uuid}${cleanExt}` : `${uuid}${cleanExt}`
}

/**
 * Neutralizes CSV formula injection in a single cell value.
 * Prefixes cells starting with =, +, @, \t, \r (or - followed by non-numeric formula chars) with a single quote.
 */
export function sanitizeCsvCell(value: string): string {
  if (!value) return value
  const first = value.charAt(0)
  if (first === '=' || first === '+' || first === '@' || first === '\t' || first === '\r') {
    return `'${value}`
  }
  if (first === '-' && !/^-\d+(\.\d+)?$/.test(value.trim())) {
    return `'${value}`
  }
  return value
}

/**
 * Sanitizes an entire CSV buffer against formula injection while preserving legitimate negative numbers.
 */
export function sanitizeCsvBuffer(buffer: Buffer | Uint8Array): Buffer {
  const text = Buffer.from(buffer).toString('utf-8')
  const lines = text.split(/\r?\n/)
  const sanitizedLines = lines.map((line) => {
    if (!line.trim()) return line
    return line
      .split(',')
      .map((cell) => {
        const trimmed = cell.trim()
        if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
          const inner = trimmed.slice(1, -1)
          const safeInner = sanitizeCsvCell(inner)
          return `"${safeInner}"`
        }
        return sanitizeCsvCell(cell)
      })
      .join(',')
  })
  return Buffer.from(sanitizedLines.join('\n'), 'utf-8')
}

function startsWithBytes(bytes: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false
  }
  return true
}

function detectExecutableSignature(bytes: Uint8Array): string | null {
  // Windows PE / DOS MZ
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return 'Executable Windows PE/MZ header detected'
  }
  // Linux ELF
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return 'Executable Linux ELF header detected'
  }
  // Mach-O 32/64 & Fat Binary
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xce, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return 'Executable Mach-O / Java class header detected'
  }
  // Unix Shebang (#!)
  if (startsWithBytes(bytes, [0x23, 0x21])) {
    return 'Executable script shebang (#!) detected'
  }
  return null
}

function verifyMagicBytes(bytes: Uint8Array, ext: string): string | null {
  const isZip =
    startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])

  // Block ZIP/JAR masquerading as non-archive formats
  if (isZip && ext !== '.docx' && ext !== '.xlsx') {
    return `Archive/ZIP signature detected inside "${ext}" file`
  }

  switch (ext) {
    case '.jpg':
    case '.jpeg':
      if (!startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
        return 'File content does not match JPEG signature'
      }
      return null

    case '.png':
      if (bytes.length >= 8) {
        if (!startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
          return 'File content does not match PNG signature'
        }
      } else if (!startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) {
        return 'File content does not match PNG signature'
      }
      return null

    case '.webp':
      if (
        !startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46], 0) ||
        !startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
      ) {
        return 'File content does not match WEBP signature'
      }
      return null

    case '.gif': {
      const head = Buffer.from(bytes.slice(0, 6)).toString('ascii')
      if (head !== 'GIF87a' && head !== 'GIF89a') {
        return 'File content does not match GIF signature'
      }
      return null
    }

    case '.pdf':
      if (!startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
        return 'File content does not match PDF (%PDF-) signature'
      }
      return null

    case '.docx':
    case '.xlsx': {
      if (!isZip) {
        return `File content does not match OOXML (${ext}) ZIP signature`
      }
      const ascii = Buffer.from(bytes).toString('latin1')
      if (/vbaProject\.bin|vbaData\.xml|macroEnabled/i.test(ascii)) {
        return `Macro-enabled Office content (vbaProject.bin) is blocked in ${ext} files`
      }
      const expectedDir = ext === '.docx' ? 'word/' : 'xl/'
      if (!ascii.includes('[Content_Types].xml') && !ascii.includes(expectedDir)) {
        return `Invalid OOXML structure for ${ext} file`
      }
      return null
    }

    case '.doc':
    case '.xls':
      if (!startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
        return `File content does not match legacy Office (${ext}) OLE signature`
      }
      return null

    case '.mp4':
    case '.mov':
      if (!startsWithBytes(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
        return `File content does not match ${ext.toUpperCase()} (ftyp) signature`
      }
      return null

    case '.webm':
      if (!startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
        return 'File content does not match WEBM signature'
      }
      return null

    case '.csv':
    case '.txt': {
      // Reject binary files masquerading as text/csv
      if (bytes.includes(0x00)) {
        return `Binary null bytes detected inside ${ext} text file`
      }
      if (
        startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46]) ||
        startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47]) ||
        startsWithBytes(bytes, [0xff, 0xd8, 0xff]) ||
        startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0])
      ) {
        return `Binary file signature detected inside ${ext} file`
      }
      return null
    }

    default:
      return `Unsupported file extension "${ext}"`
  }
}

const SCRIPT_PAYLOAD_PATTERNS: readonly { regex: RegExp; label: string }[] = [
  { regex: /<\?php\b/i, label: 'Embedded PHP tag (<?php)' },
  { regex: /<\?=/i, label: 'Embedded PHP short tag (<?=)' },
  { regex: /<%[\s\S]{0,80}%>/i, label: 'Embedded server-side script tag (<%...%>)' },
  { regex: /<script[\s>]/i, label: 'Embedded <script> tag' },
  { regex: /<\/script>/i, label: 'Embedded </script> tag' },
  { regex: /\bjavascript\s*:/i, label: 'Embedded javascript: URI' },
  { regex: /\bvbscript\s*:/i, label: 'Embedded vbscript: URI' },
  { regex: /\bon(?:error|load|click|mouseover|focus)\s*=/i, label: 'Embedded HTML event handler' },
  { regex: /\beval\s*\(/i, label: 'Suspicious eval() payload' },
  { regex: /\bnew\s+Function\s*\(/i, label: 'Suspicious Function() constructor payload' },
  { regex: /\bchild_process\b/i, label: 'Suspicious child_process reference' },
  { regex: /\bActiveXObject\b/i, label: 'Suspicious ActiveXObject reference' },
  { regex: /\bWScript\.Shell\b/i, label: 'Suspicious WScript.Shell reference' },
  { regex: /\bpowershell(?:\.exe)?\b/i, label: 'Suspicious PowerShell reference' },
]

const PDF_ACTIVE_TRIGGERS_REGEX =
  /\/(JavaScript|JS|OpenAction|AA|Launch|RichMedia|EmbeddedFiles|SubmitForm)\b/

function inspectActivePayloads(bytes: Uint8Array, ext: string): string | null {
  // For OOXML (ZIP), compressed XML is binary; we already checked vbaProject.bin in verifyMagicBytes
  if (ext === '.docx' || ext === '.xlsx') {
    return null
  }

  // Decode latin1 (1:1 byte-to-char mapping, preserves ASCII signatures without UTF-8 replacement distortion)
  const sample = Buffer.from(bytes).toString('latin1')

  if (ext === '.pdf') {
    const pdfMatch = sample.match(PDF_ACTIVE_TRIGGERS_REGEX)
    if (pdfMatch) {
      return `PDF contains blocked active/scriptable object (${pdfMatch[0]})`
    }
  }

  // Check for polyglot / embedded script payloads in text, PDF, and image/media files
  for (const { regex, label } of SCRIPT_PAYLOAD_PATTERNS) {
    if (regex.test(sample)) {
      return `${label} detected inside ${ext} file`
    }
  }

  return null
}

async function emitBlockedUploadAudit(
  file: File | null | undefined,
  options: ValidateUploadedFileOptions,
  threatReason: string
): Promise<void> {
  if (options.skipAuditLog) return

  try {
    let ipAddress = options.ipAddress ?? null
    let userAgent = options.userAgent ?? null

    if (!ipAddress || !userAgent) {
      try {
        const { headers } = await import('next/headers')
        const h = await headers()
        if (!ipAddress) {
          const fwd = h.get('x-forwarded-for')
          ipAddress = fwd ? fwd.split(',')[0].trim() : h.get('x-real-ip')
        }
        if (!userAgent) {
          userAgent = h.get('user-agent')
        }
      } catch {
        // Outside Next.js request context (e.g. unit tests)
      }
    }

    await logSecurityEvent({
      eventType: 'malicious_upload_blocked',
      status: 'Failed',
      isSuspicious: true,
      flagReason: threatReason,
      userId: options.userId ?? null,
      employeeId: options.employeeId ?? null,
      employeeIdNumber: options.employeeIdNumber ?? null,
      employeeName: options.employeeName ?? null,
      ipAddress,
      userAgent: userAgent || 'Unknown',
      authMethod: 'FileUpload',
      metadata: {
        context: options.context || options.profile,
        profile: options.profile,
        filename: file?.name || 'unknown',
        declared_mime: file?.type || 'unknown',
        file_size: file?.size ?? 0,
        threat_reason: threatReason,
      },
    })
  } catch {
    // Non-blocking audit logging
  }
}

/**
 * Validates an uploaded File on the server using 7 defense-in-depth checks.
 */
export async function validateUploadedFile(
  file: File | null | undefined,
  options: ValidateUploadedFileOptions
): Promise<FileValidationResult> {
  const reject = async (error: string, threatReason: string): Promise<RejectedFileResult> => {
    await emitBlockedUploadAudit(file, options, threatReason)
    return { valid: false, error, threatReason }
  }

  if (!file || typeof (file as any).arrayBuffer !== 'function') {
    return reject('No valid file provided.', 'Missing or invalid File object')
  }

  // 1. Filename sanitization & double-extension / traversal check
  const nameCheck = inspectFilename(file.name)
  if (!nameCheck.valid || !nameCheck.extension || !nameCheck.sanitizedName) {
    return reject(
      nameCheck.error || 'Invalid filename.',
      `Filename check failed: ${nameCheck.error || file.name}`
    )
  }

  const ext = nameCheck.extension
  if (DANGEROUS_EXTENSIONS.has(ext)) {
    return reject(
      `File type "${ext}" is strictly blocked for security.`,
      `Blocked dangerous extension: ${ext}`
    )
  }

  // 2. Strict allowlist by profile
  const profileConfig = UPLOAD_PROFILES[options.profile]
  const allowedExts = options.allowedExtensions ?? profileConfig.allowedExtensions
  if (!allowedExts.includes(ext)) {
    return reject(
      `File type "${ext}" is not allowed. Allowed: ${allowedExts.join(', ')}.`,
      `Disallowed extension "${ext}" for profile ${options.profile}`
    )
  }

  // 3. File size & empty-file guard
  const maxBytes = options.maxSizeBytes ?? profileConfig.maxSizeBytes
  if (typeof file.size !== 'number' || file.size <= 0) {
    return reject('Empty files (0 bytes) are not allowed.', 'Empty file (0 bytes)')
  }

  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(maxBytes % (1024 * 1024) === 0 ? 0 : 1)
    const fileMb = (file.size / (1024 * 1024)).toFixed(2)
    return reject(
      `File size exceeds ${maxMb}MB limit (selected: ${fileMb} MB).`,
      `Oversized file: ${file.size} bytes > ${maxBytes} bytes`
    )
  }

  // Read actual bytes
  let buffer: Buffer
  try {
    const ab = await file.arrayBuffer()
    buffer = Buffer.from(ab)
  } catch {
    return reject('Failed to read uploaded file bytes.', 'Unreadable ArrayBuffer')
  }

  if (buffer.byteLength <= 0) {
    return reject('Empty files (0 bytes) are not allowed.', 'Empty ArrayBuffer (0 bytes)')
  }

  if (buffer.byteLength > maxBytes) {
    return reject(
      `File size exceeds allowed limit.`,
      `Tampered size: buffer ${buffer.byteLength} > max ${maxBytes}`
    )
  }

  if (buffer.byteLength !== file.size) {
    return reject(
      'Uploaded file size mismatch detected.',
      `Tampered file.size (${file.size}) vs buffer.byteLength (${buffer.byteLength})`
    )
  }

  // Declared MIME type consistency check (if browser provided a non-generic MIME)
  const declaredMime = (file.type || '').toLowerCase().trim()
  if (declaredMime && declaredMime !== 'application/octet-stream') {
    const compatibleMimes = COMPATIBLE_MIMES_BY_EXT[ext]
    if (compatibleMimes && !compatibleMimes.has(declaredMime)) {
      return reject(
        `Declared file type "${declaredMime}" does not match "${ext}" extension.`,
        `MIME mismatch: declared "${declaredMime}" for "${ext}"`
      )
    }
  }

  // 4. Executable magic-header & binary signature verification
  const bytes = new Uint8Array(buffer)
  const execSig = detectExecutableSignature(bytes)
  if (execSig) {
    return reject(
      'Executable or binary script content is strictly blocked.',
      `${execSig} (disguised as ${ext})`
    )
  }

  const magicError = verifyMagicBytes(bytes, ext)
  if (magicError) {
    return reject(
      `File content verification failed: ${magicError}.`,
      `Magic-byte mismatch for ${ext}: ${magicError}`
    )
  }

  // 5. Active payload & script inspection
  const payloadThreat = inspectActivePayloads(bytes, ext)
  if (payloadThreat) {
    return reject(
      `Security check blocked potentially malicious file content: ${payloadThreat}.`,
      payloadThreat
    )
  }

  return {
    valid: true,
    buffer,
    sanitizedName: nameCheck.sanitizedName,
    extension: ext,
    contentType: EXTENSION_TO_CANONICAL_MIME[ext] || 'application/octet-stream',
    byteLength: buffer.byteLength,
  }
}
