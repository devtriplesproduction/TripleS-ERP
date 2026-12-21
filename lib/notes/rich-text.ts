/**
 * TripleS ERP — Personal Notes Rich-Text Utilities
 * Client & Server safe HTML sanitization, auto-linkification, and plain-text extraction.
 */

export interface NoteColorSwatch {
  id: string
  label: string
  value: string
  previewBg: string
}

export const HIGHLIGHT_COLORS: NoteColorSwatch[] = [
  { id: 'yellow', label: 'Yellow', value: 'rgba(250, 204, 21, 0.32)', previewBg: '#facc15' },
  { id: 'amber', label: 'Amber', value: 'rgba(245, 158, 11, 0.30)', previewBg: '#f59e0b' },
  { id: 'green', label: 'Green', value: 'rgba(34, 197, 94, 0.28)', previewBg: '#22c55e' },
  { id: 'cyan', label: 'Cyan', value: 'rgba(6, 182, 212, 0.28)', previewBg: '#06b6d4' },
  { id: 'blue', label: 'Blue', value: 'rgba(59, 130, 246, 0.28)', previewBg: '#3b82f6' },
  { id: 'violet', label: 'Violet', value: 'rgba(168, 85, 247, 0.28)', previewBg: '#a855f7' },
  { id: 'rose', label: 'Rose', value: 'rgba(244, 63, 94, 0.28)', previewBg: '#f43f5e' },
]

export const TEXT_COLORS: NoteColorSwatch[] = [
  { id: 'default', label: 'Default', value: '', previewBg: 'currentColor' },
  { id: 'muted', label: 'Muted', value: '#64748b', previewBg: '#64748b' },
  { id: 'emerald', label: 'Emerald', value: '#10b981', previewBg: '#10b981' },
  { id: 'sky', label: 'Sky', value: '#0ea5e9', previewBg: '#0ea5e9' },
  { id: 'amber', label: 'Amber', value: '#f59e0b', previewBg: '#f59e0b' },
  { id: 'rose', label: 'Rose', value: '#f43f5e', previewBg: '#f43f5e' },
  { id: 'violet', label: 'Violet', value: '#8b5cf6', previewBg: '#8b5cf6' },
]

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'span',
  'ul',
  'ol',
  'li',
  'a',
  'code',
])

const TAG_ALIASES: Record<string, string> = {
  div: 'p',
  strike: 's',
  del: 's',
  font: 'span',
}

const SAFE_CSS_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)|hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(\s*,\s*(0|1|0?\.\d+))?\s*\)|[a-zA-Z]{3,20})$/

const SAFE_CLASS_RE = /^(note-[a-z0-9-]+(\s+note-[a-z0-9-]+)*)$/i

export function hasHtmlTags(value: string): boolean {
  return /<\/?[a-zA-Z][^>]*>/.test(value)
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
}

/**
 * Validates and normalizes an external URL.
 * Only permits http:// and https:// URLs (normalizes www.* to https://www.*).
 */
export function normalizeUrl(rawUrl: string): string | null {
  if (!rawUrl) return null
  // Strip control characters and whitespace that could obfuscate javascript:
  const cleaned = decodeBasicEntities(rawUrl)
    .replace(/[\u0000-\u001F\u007F\s]+/g, '')
    .trim()

  if (!cleaned) return null

  const candidate = /^www\./i.test(cleaned) ? `https://${cleaned}` : cleaned
  if (!/^https?:\/\//i.test(candidate)) {
    return null
  }

  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.href
  } catch {
    return null
  }
}

function sanitizeStyleAttribute(rawStyle: string): string {
  const safeParts: string[] = []
  const declarations = rawStyle.split(';')

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':')
    if (colonIdx === -1) continue

    const prop = decl.slice(0, colonIdx).trim().toLowerCase()
    const val = decl.slice(colonIdx + 1).trim()

    if (!val || /url\s*\(|expression\s*\(|javascript:/i.test(val)) {
      continue
    }

    if (prop === 'color' || prop === 'background-color') {
      if (SAFE_CSS_COLOR_RE.test(val)) {
        safeParts.push(`${prop}: ${val}`)
      }
    }
  }

  return safeParts.join('; ')
}

function extractAttribute(attrString: string, attrName: string): string | null {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'i'
  )
  const match = attrString.match(re)
  if (!match) return null
  return match[1] ?? match[2] ?? match[3] ?? null
}

/**
 * Sanitizes note HTML against a strict tag & attribute allowlist.
 * Plain text without HTML tags is returned untouched for backward compatibility.
 */
export function sanitizeNoteHtml(input: string): string {
  if (!input) return ''
  if (!hasHtmlTags(input)) return input

  // 1. Remove dangerous blocks & comments completely
  let cleaned = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*\/?>/gi, '')

  // 2. Process remaining tags token-by-token
  const tokens = cleaned.split(/(<[^>]+>)/g)
  const out: string[] = []
  // Track whether we skipped opening an invalid <a> so we also skip its </a>
  const anchorSkipStack: boolean[] = []

  for (const token of tokens) {
    if (!token) continue
    if (!token.startsWith('<') || !token.endsWith('>')) {
      out.push(token)
      continue
    }

    const inner = token.slice(1, -1).trim()
    if (!inner || inner.startsWith('!') || inner.startsWith('?')) {
      continue
    }

    const isClosing = inner.startsWith('/')
    const rawTagPart = isClosing ? inner.slice(1).trim() : inner
    const tagMatch = rawTagPart.match(/^([a-zA-Z0-9]+)/)
    if (!tagMatch) continue

    const rawTagName = tagMatch[1].toLowerCase()
    const tagName = TAG_ALIASES[rawTagName] || rawTagName

    if (!ALLOWED_TAGS.has(tagName)) {
      continue
    }

    if (isClosing) {
      if (tagName === 'br') continue
      if (tagName === 'a') {
        const wasSkipped = anchorSkipStack.pop()
        if (wasSkipped) continue
      }
      out.push(`</${tagName}>`)
      continue
    }

    const attrString = rawTagPart.slice(tagMatch[1].length)

    if (tagName === 'br') {
      out.push('<br>')
      continue
    }

    if (tagName === 'a') {
      const rawHref = extractAttribute(attrString, 'href')
      const safeHref = rawHref ? normalizeUrl(rawHref) : null
      if (!safeHref) {
        anchorSkipStack.push(true)
        continue
      }
      anchorSkipStack.push(false)
      out.push(
        `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">`
      )
      continue
    }

    if (tagName === 'span') {
      const attrs: string[] = []
      const rawStyle = extractAttribute(attrString, 'style')
      // Support legacy <font color="..."> mapped to span
      const legacyColor = rawTagName === 'font' ? extractAttribute(attrString, 'color') : null
      const styleToSanitize = [
        rawStyle || '',
        legacyColor ? `color: ${legacyColor}` : '',
      ]
        .filter(Boolean)
        .join('; ')

      if (styleToSanitize) {
        const safeStyle = sanitizeStyleAttribute(styleToSanitize)
        if (safeStyle) {
          attrs.push(`style="${escapeHtml(safeStyle)}"`)
        }
      }

      const rawClass = extractAttribute(attrString, 'class')
      if (rawClass && SAFE_CLASS_RE.test(rawClass.trim())) {
        attrs.push(`class="${escapeHtml(rawClass.trim())}"`)
      }

      out.push(attrs.length > 0 ? `<span ${attrs.join(' ')}>` : '<span>')
      continue
    }

    if (tagName === 'ul' || tagName === 'ol' || tagName === 'li' || tagName === 'p') {
      const rawClass = extractAttribute(attrString, 'class')
      if (rawClass && SAFE_CLASS_RE.test(rawClass.trim())) {
        out.push(`<${tagName} class="${escapeHtml(rawClass.trim())}">`)
      } else {
        out.push(`<${tagName}>`)
      }
      continue
    }

    // b, strong, i, em, u, s, code — no attributes allowed
    out.push(`<${tagName}>`)
  }

  return out.join('')
}

const URL_IN_TEXT_RE = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi
const TRAILING_PUNCT_RE = /[.,;:!?)\]}]+$/

/**
 * Wraps bare URLs in text segments of HTML with safe <a> tags.
 * Skips URLs already inside <a> or <code> elements.
 */
export function autoLinkifyHtml(html: string): string {
  if (!html) return ''

  const tokens = html.split(/(<[^>]+>)/g)
  let anchorDepth = 0
  let codeDepth = 0

  return tokens
    .map((token) => {
      if (!token) return ''
      if (token.startsWith('<') && token.endsWith('>')) {
        const lower = token.toLowerCase()
        if (/^<a[\s>]/.test(lower)) anchorDepth++
        else if (/^<\/a\s*>/.test(lower)) anchorDepth = Math.max(0, anchorDepth - 1)
        else if (/^<code[\s>]/.test(lower)) codeDepth++
        else if (/^<\/code\s*>/.test(lower)) codeDepth = Math.max(0, codeDepth - 1)
        return token
      }

      if (anchorDepth > 0 || codeDepth > 0) {
        return token
      }

      return token.replace(URL_IN_TEXT_RE, (match) => {
        const punctMatch = match.match(TRAILING_PUNCT_RE)
        const trailing = punctMatch ? punctMatch[0] : ''
        const urlPart = trailing ? match.slice(0, -trailing.length) : match
        const safeHref = normalizeUrl(urlPart)
        if (!safeHref) return match
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${urlPart}</a>${trailing}`
      })
    })
    .join('')
}

/**
 * Formats stored note content (legacy plain text or sanitized HTML)
 * into safe, linkified HTML for rendering in cards and editors.
 */
export function formatNoteHtmlForDisplay(raw: string): string {
  if (!raw) return ''
  if (!hasHtmlTags(raw)) {
    const escaped = escapeHtml(raw).replace(/\r?\n/g, '<br>')
    return autoLinkifyHtml(escaped)
  }
  return autoLinkifyHtml(sanitizeNoteHtml(raw))
}

/**
 * Strips HTML tags and decodes entities to produce searchable plain text.
 */
export function stripNoteHtml(raw: string): string {
  if (!raw) return ''
  if (!hasHtmlTags(raw)) return raw.trim()

  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol)>/gi, ' ')
    .replace(/<[^>]+>/g, '')

  return decodeBasicEntities(withBreaks)
    .replace(/\s+/g, ' ')
    .trim()
}

export function isNoteContentEmpty(raw: string): boolean {
  return stripNoteHtml(raw).length === 0
}
