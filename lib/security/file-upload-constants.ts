/**
 * Shared File Upload Security Constants & Client-Safe Pre-Validation
 * Safe to import in both 'use client' components and Server Actions.
 */

export type UploadProfile = 'IMAGE_ONLY' | 'DOCUMENT' | 'BANK_STATEMENT' | 'CONTENT_MEDIA'

export interface UploadProfileConfig {
  label: string
  allowedExtensions: readonly string[]
  allowedMimeTypes: readonly string[]
  maxSizeBytes: number
  acceptAttribute: string
}

/**
 * Hard-blocked dangerous, executable, script, active-web, and macro-enabled extensions.
 * Blocked unconditionally across ALL upload profiles, including as double/stacked extensions.
 */
export const DANGEROUS_EXTENSIONS: ReadonlySet<string> = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.vbs', '.vbe',
  '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx',
  '.php', '.phtml', '.phar', '.jsp', '.jspx', '.asp', '.aspx',
  '.py', '.rb', '.pl', '.cgi',
  '.jar', '.war', '.msi', '.msix', '.apk', '.ipa', '.deb', '.rpm',
  '.iso', '.img', '.hta', '.wsf', '.wsh', '.scr', '.pif', '.com',
  '.cpl', '.lnk', '.reg', '.sys', '.drv',
  '.html', '.htm', '.xhtml', '.svg', '.swf',
  '.docm', '.xlsm', '.pptm', '.dotm',
])

export const UPLOAD_PROFILES: Record<UploadProfile, UploadProfileConfig> = {
  IMAGE_ONLY: {
    label: 'Images (JPG, PNG, WEBP)',
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    allowedMimeTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    acceptAttribute: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  },
  DOCUMENT: {
    label: 'Documents & Images (PDF, Word, Excel, CSV, TXT, JPG, PNG, WEBP)',
    allowedExtensions: [
      '.pdf', '.jpg', '.jpeg', '.png', '.webp',
      '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt',
    ],
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv', 'application/csv', 'text/plain',
    ],
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB default
    acceptAttribute: '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt',
  },
  BANK_STATEMENT: {
    label: 'Bank Statements (CSV, XLS, XLSX, PDF)',
    allowedExtensions: ['.csv', '.xls', '.xlsx', '.pdf'],
    allowedMimeTypes: [
      'text/csv', 'application/csv', 'text/plain',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/pdf',
    ],
    maxSizeBytes: 10 * 1024 * 1024, // 10 MB
    acceptAttribute: '.csv,.xls,.xlsx,.pdf',
  },
  CONTENT_MEDIA: {
    label: 'Content Media & Docs (Images, PDF, Video, Word)',
    allowedExtensions: [
      '.jpg', '.jpeg', '.png', '.webp', '.gif',
      '.pdf', '.mp4', '.mov', '.webm', '.doc', '.docx',
    ],
    allowedMimeTypes: [
      'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf',
      'video/mp4', 'video/quicktime', 'video/webm',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    maxSizeBytes: 25 * 1024 * 1024, // 25 MB
    acceptAttribute: '.jpg,.jpeg,.png,.webp,.gif,.pdf,.mp4,.mov,.webm,.doc,.docx',
  },
}

/**
 * Inspects a filename for path traversal, null bytes, control chars,
 * and dangerous or stacked/double extensions.
 */
export function inspectFilename(rawName: string): {
  valid: boolean
  error?: string
  extension?: string
  sanitizedName?: string
} {
  if (!rawName || typeof rawName !== 'string') {
    return { valid: false, error: 'Filename is missing.' }
  }

  // Null bytes or URL-encoded null bytes
  if (rawName.includes('\0') || /%00/i.test(rawName)) {
    return { valid: false, error: 'Invalid filename: null byte detected.' }
  }

  // Control characters
  if (/[\x00-\x1f\x7f]/.test(rawName)) {
    return { valid: false, error: 'Invalid filename: control characters detected.' }
  }

  // Path traversal or directory separators
  if (
    rawName.includes('/') ||
    rawName.includes('\\') ||
    rawName.includes('..')
  ) {
    return { valid: false, error: 'Invalid filename: path traversal characters are not allowed.' }
  }

  const trimmed = rawName.trim()
  if (!trimmed || trimmed.startsWith('.') || trimmed.endsWith('.')) {
    return { valid: false, error: 'Invalid filename format.' }
  }

  const parts = trimmed.split('.')
  if (parts.length < 2) {
    return { valid: false, error: 'File must have a valid extension.' }
  }

  const baseName = parts[0]
  if (!baseName || !baseName.trim()) {
    return { valid: false, error: 'Filename cannot be empty.' }
  }

  // Check EVERY extension segment (blocks double/stacked dangerous extensions like photo.jpg.php or payload.php.png)
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i].toLowerCase().trim()
    if (!seg) {
      return { valid: false, error: 'Invalid filename: empty extension segment.' }
    }
    const extWithDot = `.${seg}`
    if (DANGEROUS_EXTENSIONS.has(extWithDot)) {
      return {
        valid: false,
        error: `Blocked dangerous file extension "${extWithDot}" in filename.`,
      }
    }
  }

  const finalExt = `.${parts[parts.length - 1].toLowerCase().trim()}`
  const sanitizedName = sanitizeSafeFilename(trimmed)

  return {
    valid: true,
    extension: finalExt,
    sanitizedName,
  }
}

/**
 * Normalizes and sanitizes a filename for safe display/metadata storage.
 * Never use the result directly as a storage key without a random UUID prefix.
 */
export function sanitizeSafeFilename(rawName: string): string {
  const withoutPath = rawName.split(/[/\\]/).pop() || 'file'
  const lastDot = withoutPath.lastIndexOf('.')
  const rawBase = lastDot > 0 ? withoutPath.slice(0, lastDot) : withoutPath
  const rawExt = lastDot > 0 ? withoutPath.slice(lastDot).toLowerCase() : ''

  const cleanBase = rawBase
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'file'

  const cleanExt = rawExt.replace(/[^a-z0-9.]/g, '')
  return `${cleanBase}${cleanExt}`
}

export interface ClientFileValidationOptions {
  profile: UploadProfile
  maxSizeBytes?: number
  allowedExtensions?: readonly string[]
}

/**
 * Client-side pre-validation helper for <input type="file"> components.
 * Provides instant user feedback before upload begins. Server-side validation remains authoritative.
 */
export function validateClientFile(
  file: File | null | undefined,
  options: ClientFileValidationOptions
): { valid: true; sanitizedName: string } | { valid: false; error: string } {
  if (!file) {
    return { valid: false, error: 'No file selected.' }
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Empty files (0 bytes) are not allowed.' }
  }

  const config = UPLOAD_PROFILES[options.profile]
  const maxBytes = options.maxSizeBytes ?? config.maxSizeBytes
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(maxBytes % (1024 * 1024) === 0 ? 0 : 1)
    const fileMb = (file.size / (1024 * 1024)).toFixed(2)
    return {
      valid: false,
      error: `File size exceeds ${maxMb}MB limit (selected: ${fileMb} MB).`,
    }
  }

  const nameCheck = inspectFilename(file.name)
  if (!nameCheck.valid || !nameCheck.extension) {
    return { valid: false, error: nameCheck.error || 'Invalid filename.' }
  }

  const allowedExts = options.allowedExtensions ?? config.allowedExtensions
  if (!allowedExts.includes(nameCheck.extension)) {
    return {
      valid: false,
      error: `File type "${nameCheck.extension}" is not allowed. Allowed: ${allowedExts.join(', ')}.`,
    }
  }

  return { valid: true, sanitizedName: nameCheck.sanitizedName || 'file' }
}
