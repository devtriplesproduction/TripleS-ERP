'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Palette,
  List,
  ListOrdered,
  CheckSquare,
  Link2,
  RemoveFormatting,
  ExternalLink,
  Unlink,
  X,
  Check,
} from 'lucide-react'
import {
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  formatNoteHtmlForDisplay,
  sanitizeNoteHtml,
  autoLinkifyHtml,
  escapeHtml,
  normalizeUrl,
  isNoteContentEmpty,
} from '@/lib/notes/rich-text'

export interface RichNoteEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  variant?: 'default' | 'compact'
  minHeight?: number
  maxHeight?: number
  autoFocus?: boolean
  onSubmitShortcut?: () => void
  onEscape?: () => void
  className?: string
}

interface ActiveFormats {
  bold: boolean
  italic: boolean
  underline: boolean
  strikeThrough: boolean
  unorderedList: boolean
  orderedList: boolean
  checklist: boolean
}

const URL_TAIL_RE = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)$/i

export function RichNoteEditor({
  value,
  onChange,
  placeholder = 'Take a note...',
  variant = 'default',
  minHeight,
  maxHeight,
  autoFocus = false,
  onSubmitShortcut,
  onEscape,
  className = '',
}: RichNoteEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const lastEmittedRef = useRef<string>(value)
  const savedRangeRef = useRef<Range | null>(null)

  const [activeFormats, setActiveFormats] = useState<ActiveFormats>({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    unorderedList: false,
    orderedList: false,
    checklist: false,
  })

  const [openPicker, setOpenPicker] = useState<'highlight' | 'text' | 'link' | null>(null)
  const [linkUrl, setLinkUrl] = useState('')
  const [linkText, setLinkText] = useState('')
  const [editingAnchor, setEditingAnchor] = useState<HTMLAnchorElement | null>(null)
  const [clickedLinkPill, setClickedLinkPill] = useState<{
    href: string
    anchor: HTMLAnchorElement
  } | null>(null)

  const resolvedMinHeight = minHeight ?? (variant === 'compact' ? 88 : 150)
  const resolvedMaxHeight = maxHeight ?? (variant === 'compact' ? 190 : 300)

  // Sync external value changes into contentEditable without clobbering cursor
  useEffect(() => {
    const el = editorRef.current
    if (!el) return

    if (value === lastEmittedRef.current && el.innerHTML !== '') {
      return
    }

    const formatted = formatNoteHtmlForDisplay(value)
    if (el.innerHTML !== formatted) {
      el.innerHTML = formatted
    }
    lastEmittedRef.current = value
  }, [value])

  // Auto-focus if requested
  useEffect(() => {
    if (!autoFocus || !editorRef.current) return
    const timer = setTimeout(() => {
      const el = editorRef.current
      if (!el) return
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }, 30)
    return () => clearTimeout(timer)
  }, [autoFocus])

  const emitChange = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const rawHtml = el.innerHTML
    const sanitized = isNoteContentEmpty(rawHtml) ? '' : sanitizeNoteHtml(rawHtml)
    lastEmittedRef.current = sanitized
    onChange(sanitized)
  }, [onChange])

  const saveSelection = useCallback(() => {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)
    if (editorRef.current?.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange()
    }
  }, [])

  const restoreSelection = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    el.focus()
    if (savedRangeRef.current) {
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(savedRangeRef.current)
    }
  }, [])

  const updateActiveFormats = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return

    let inChecklist = false
    let node: Node | null = sel.anchorNode
    while (node && node !== el) {
      if (node instanceof HTMLElement && node.classList.contains('note-checklist')) {
        inChecklist = true
        break
      }
      node = node.parentNode
    }

    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        unorderedList: !inChecklist && document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
        checklist: inChecklist,
      })
    } catch {
      // Ignore queryCommandState errors in non-standard DOM states
    }
  }, [])

  useEffect(() => {
    const handleSelectionChange = () => {
      updateActiveFormats()
    }
    document.addEventListener('selectionchange', handleSelectionChange)
    return () => document.removeEventListener('selectionchange', handleSelectionChange)
  }, [updateActiveFormats])

  const execCommand = (command: string, val?: string) => {
    editorRef.current?.focus()
    document.execCommand(command, false, val)
    updateActiveFormats()
    emitChange()
  }

  // Toggle Checklist
  const handleToggleChecklist = () => {
    const el = editorRef.current
    if (!el) return
    el.focus()

    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return

    // Check if already inside a checklist
    let currentLi: HTMLElement | null = null
    let currentList: HTMLElement | null = null
    let node: Node | null = sel.anchorNode
    while (node && node !== el) {
      if (node instanceof HTMLElement) {
        if (!currentLi && node.tagName === 'LI') currentLi = node
        if (node.tagName === 'UL' && node.classList.contains('note-checklist')) {
          currentList = node
          break
        }
      }
      node = node.parentNode
    }

    if (currentList && currentLi) {
      // Convert checklist item back to paragraph
      const p = document.createElement('p')
      p.innerHTML = currentLi.innerHTML || '<br>'
      currentList.parentNode?.insertBefore(p, currentList.nextSibling)
      currentLi.remove()
      if (currentList.children.length === 0) {
        currentList.remove()
      }
      const range = document.createRange()
      range.selectNodeContents(p)
      range.collapse(false)
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      const selectedText = sel.toString().trim()
      const itemHtml = selectedText ? escapeHtml(selectedText) : ''
      document.execCommand(
        'insertHTML',
        false,
        `<ul class="note-checklist"><li class="note-check-item">${itemHtml || '<br>'}</li></ul>`
      )
    }

    updateActiveFormats()
    emitChange()
  }

  // Apply Highlight Color
  const applyHighlightColor = (colorValue: string) => {
    restoreSelection()
    if (!colorValue) {
      // Clear highlight
      try {
        document.execCommand('hiliteColor', false, 'transparent')
      } catch {
        document.execCommand('backColor', false, 'transparent')
      }
      // Also strip background-color on any parent span if collapsed
      const sel = window.getSelection()
      if (sel && sel.anchorNode) {
        const parentSpan =
          sel.anchorNode instanceof HTMLElement
            ? sel.anchorNode.closest('span')
            : sel.anchorNode.parentElement?.closest('span')
        if (parentSpan && editorRef.current?.contains(parentSpan)) {
          parentSpan.style.backgroundColor = ''
        }
      }
    } else {
      try {
        document.execCommand('styleWithCSS', false, 'true')
      } catch {}
      document.execCommand('hiliteColor', false, colorValue)
    }
    setOpenPicker(null)
    emitChange()
  }

  // Apply Text Color
  const applyTextColor = (colorValue: string) => {
    restoreSelection()
    if (!colorValue) {
      const sel = window.getSelection()
      if (sel && sel.anchorNode) {
        const parentSpan =
          sel.anchorNode instanceof HTMLElement
            ? sel.anchorNode.closest('span')
            : sel.anchorNode.parentElement?.closest('span')
        if (parentSpan && editorRef.current?.contains(parentSpan)) {
          parentSpan.style.color = ''
        }
      }
      document.execCommand('foreColor', false, 'inherit')
    } else {
      try {
        document.execCommand('styleWithCSS', false, 'true')
      } catch {}
      document.execCommand('foreColor', false, colorValue)
    }
    setOpenPicker(null)
    emitChange()
  }

  // Clear formatting
  const handleClearFormatting = () => {
    editorRef.current?.focus()
    document.execCommand('removeFormat', false)
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      const container =
        range.commonAncestorContainer instanceof HTMLElement
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement
      if (container && editorRef.current?.contains(container)) {
        const spans = container.querySelectorAll('span')
        spans.forEach((span) => {
          if (sel.containsNode(span, true)) {
            span.removeAttribute('style')
          }
        })
      }
    }
    updateActiveFormats()
    emitChange()
  }

  // Open Link Popover
  const handleOpenLinkPicker = (anchorToEdit?: HTMLAnchorElement | null) => {
    saveSelection()
    if (anchorToEdit) {
      setEditingAnchor(anchorToEdit)
      setLinkUrl(anchorToEdit.getAttribute('href') || '')
      setLinkText(anchorToEdit.textContent || '')
    } else {
      const sel = window.getSelection()
      const anchorFromSel =
        sel?.anchorNode instanceof HTMLElement
          ? sel.anchorNode.closest('a')
          : sel?.anchorNode?.parentElement?.closest('a')
      if (anchorFromSel && editorRef.current?.contains(anchorFromSel)) {
        setEditingAnchor(anchorFromSel)
        setLinkUrl(anchorFromSel.getAttribute('href') || '')
        setLinkText(anchorFromSel.textContent || '')
      } else {
        setEditingAnchor(null)
        setLinkUrl('')
        setLinkText(sel?.toString() || '')
      }
    }
    setOpenPicker((prev) => (prev === 'link' ? null : 'link'))
  }

  const handleApplyLink = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const safeHref = normalizeUrl(linkUrl.trim())
    if (!safeHref) return

    if (editingAnchor && editorRef.current?.contains(editingAnchor)) {
      editingAnchor.setAttribute('href', safeHref)
      editingAnchor.setAttribute('target', '_blank')
      editingAnchor.setAttribute('rel', 'noopener noreferrer')
      if (linkText.trim()) {
        editingAnchor.textContent = linkText.trim()
      }
    } else {
      restoreSelection()
      const label = linkText.trim() || safeHref
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
      )
    }

    setOpenPicker(null)
    setEditingAnchor(null)
    setLinkUrl('')
    setLinkText('')
    setClickedLinkPill(null)
    emitChange()
  }

  const handleUnlink = (targetAnchor?: HTMLAnchorElement | null) => {
    const anchor = targetAnchor || editingAnchor
    if (anchor && editorRef.current?.contains(anchor)) {
      const textNode = document.createTextNode(anchor.textContent || '')
      anchor.parentNode?.replaceChild(textNode, anchor)
    } else {
      restoreSelection()
      document.execCommand('unlink', false)
    }
    setOpenPicker(null)
    setEditingAnchor(null)
    setClickedLinkPill(null)
    emitChange()
  }

  // Auto-linkify a bare URL right before the caret on Space / Enter
  const tryAutoLinkifyAtCaret = useCallback((): boolean => {
    const el = editorRef.current
    const sel = window.getSelection()
    if (!el || !sel || !sel.isCollapsed || sel.rangeCount === 0) return false

    const range = sel.getRangeAt(0)
    const node = range.startContainer
    if (node.nodeType !== Node.TEXT_NODE) return false

    // Do not auto-linkify if already inside <a> or <code>
    const parentEl = node.parentElement
    if (!parentEl || parentEl.closest('a') || parentEl.closest('code')) return false

    const textBeforeCaret = (node.textContent || '').slice(0, range.startOffset)
    const match = textBeforeCaret.match(URL_TAIL_RE)
    if (!match) return false

    const rawUrl = match[1]
    const cleanUrl = rawUrl.replace(/[.,;:!?)\]}]+$/, '')
    const trailing = rawUrl.slice(cleanUrl.length)
    const safeHref = normalizeUrl(cleanUrl)
    if (!safeHref) return false

    const startIdx = textBeforeCaret.length - rawUrl.length
    const fullText = node.textContent || ''
    const beforeText = fullText.slice(0, startIdx)
    const afterText = fullText.slice(range.startOffset)

    const parent = node.parentNode
    if (!parent) return false

    const frag = document.createDocumentFragment()
    if (beforeText) frag.appendChild(document.createTextNode(beforeText))

    const a = document.createElement('a')
    a.href = safeHref
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.textContent = cleanUrl
    frag.appendChild(a)

    const afterNode = document.createTextNode(`${trailing}${afterText}`)
    frag.appendChild(afterNode)

    parent.replaceChild(frag, node)

    // Place caret right after the trailing text (or after <a>)
    const newRange = document.createRange()
    newRange.setStart(afterNode, trailing.length)
    newRange.collapse(true)
    sel.removeAllRanges()
    sel.addRange(newRange)

    return true
  }, [])

  // Smart Paste Handler
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const htmlData = e.clipboardData.getData('text/html')
    const textData = e.clipboardData.getData('text/plain')

    const sel = window.getSelection()
    const trimmedPlain = textData.trim()
    const singleUrl = trimmedPlain && !/\s/.test(trimmedPlain) ? normalizeUrl(trimmedPlain) : null

    // If user pasted a single URL over selected text, wrap selection in a link
    if (singleUrl && sel && !sel.isCollapsed && sel.toString().trim()) {
      const selectedLabel = escapeHtml(sel.toString())
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${escapeHtml(singleUrl)}" target="_blank" rel="noopener noreferrer">${selectedLabel}</a>`
      )
      emitChange()
      return
    }

    if (htmlData) {
      const cleanHtml = autoLinkifyHtml(sanitizeNoteHtml(htmlData))
      document.execCommand('insertHTML', false, cleanHtml)
      emitChange()
      return
    }

    if (textData) {
      const escaped = escapeHtml(textData).replace(/\r?\n/g, '<br>')
      const linkified = autoLinkifyHtml(escaped)
      document.execCommand('insertHTML', false, linkified)
      emitChange()
    }
  }

  // Keyboard shortcuts & auto-linkify on Space / Enter
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      onSubmitShortcut?.()
      return
    }

    if (e.key === 'Escape') {
      if (openPicker || clickedLinkPill) {
        e.preventDefault()
        e.stopPropagation()
        setOpenPicker(null)
        setClickedLinkPill(null)
        return
      }
      onEscape?.()
      return
    }

    if (e.key === ' ' || e.key === 'Enter') {
      const linked = tryAutoLinkifyAtCaret()
      if (linked) {
        emitChange()
      }
    }

    // Handle Enter inside checklist to continue with another checklist item or exit if empty
    if (e.key === 'Enter' && !e.shiftKey) {
      const sel = window.getSelection()
      const li =
        sel?.anchorNode instanceof HTMLElement
          ? sel.anchorNode.closest('li.note-check-item')
          : sel?.anchorNode?.parentElement?.closest('li.note-check-item')

      if (li && editorRef.current?.contains(li)) {
        if (!li.textContent?.trim()) {
          e.preventDefault()
          const ul = li.parentElement
          const p = document.createElement('p')
          p.innerHTML = '<br>'
          ul?.parentNode?.insertBefore(p, ul.nextSibling)
          li.remove()
          if (ul && ul.children.length === 0) ul.remove()
          const range = document.createRange()
          range.setStart(p, 0)
          range.collapse(true)
          sel?.removeAllRanges()
          sel?.addRange(range)
          emitChange()
        }
      }
    }
  }

  // Handle clicks inside editor (links & checklist checkboxes)
  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement

    // 1. Link click handling
    const anchor = target.closest('a') as HTMLAnchorElement | null
    if (anchor && editorRef.current?.contains(anchor)) {
      const href = normalizeUrl(anchor.getAttribute('href') || '')
      if (href) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          window.open(href, '_blank', 'noopener,noreferrer')
          return
        }
        setClickedLinkPill({ href, anchor })
        return
      }
    } else {
      setClickedLinkPill(null)
    }

    // 2. Checklist checkbox click (left 22px gutter of li.note-check-item)
    const checkLi = target.closest('li.note-check-item') as HTMLElement | null
    if (checkLi && editorRef.current?.contains(checkLi)) {
      const rect = checkLi.getBoundingClientRect()
      if (e.clientX - rect.left <= 24) {
        e.preventDefault()
        checkLi.classList.toggle('note-check-done')
        emitChange()
      }
    }
  }

  const btnBase =
    'p-1.5 rounded-md transition-colors cursor-pointer flex items-center justify-center shrink-0'
  const btnInactive = 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
  const btnActive = 'bg-muted text-foreground font-semibold'

  return (
    <div
      className={`relative flex flex-col rounded-xl border border-border/80 bg-background/70 focus-within:border-foreground/40 transition-colors ${className}`}
    >
      {/* Formatting Toolbar */}
      <div
        className={`flex items-center flex-wrap gap-0.5 border-b border-border/50 bg-muted/30 rounded-t-xl ${
          variant === 'compact' ? 'px-1.5 py-1' : 'px-2 py-1.5'
        }`}
      >
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('bold')
          }}
          title="Bold (Ctrl+B)"
          className={`${btnBase} ${activeFormats.bold ? btnActive : btnInactive}`}
        >
          <Bold className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('italic')
          }}
          title="Italic (Ctrl+I)"
          className={`${btnBase} ${activeFormats.italic ? btnActive : btnInactive}`}
        >
          <Italic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('underline')
          }}
          title="Underline (Ctrl+U)"
          className={`${btnBase} ${activeFormats.underline ? btnActive : btnInactive}`}
        >
          <Underline className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('strikeThrough')
          }}
          title="Strikethrough"
          className={`${btnBase} ${activeFormats.strikeThrough ? btnActive : btnInactive}`}
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-border/60 mx-0.5" />

        {/* Highlight Color Picker */}
        <div className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault()
              saveSelection()
              setOpenPicker((prev) => (prev === 'highlight' ? null : 'highlight'))
            }}
            title="Highlight color"
            className={`${btnBase} ${openPicker === 'highlight' ? btnActive : btnInactive}`}
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          {openPicker === 'highlight' && (
            <div
              data-rich-editor-popover="true"
              className="absolute left-0 top-full mt-1.5 z-50 p-2 rounded-xl border border-border bg-card shadow-xl flex items-center gap-1.5 min-w-max"
            >
              {HIGHLIGHT_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    applyHighlightColor(swatch.value)
                  }}
                  className="w-5 h-5 rounded-full border border-border/70 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: swatch.previewBg }}
                />
              ))}
              <button
                type="button"
                title="Clear highlight"
                onMouseDown={(e) => {
                  e.preventDefault()
                  applyHighlightColor('')
                }}
                className="px-1.5 py-0.5 text-[10px] font-medium rounded-md border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer ml-0.5"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Text Color Picker */}
        <div className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault()
              saveSelection()
              setOpenPicker((prev) => (prev === 'text' ? null : 'text'))
            }}
            title="Text color"
            className={`${btnBase} ${openPicker === 'text' ? btnActive : btnInactive}`}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>

          {openPicker === 'text' && (
            <div
              data-rich-editor-popover="true"
              className="absolute left-0 top-full mt-1.5 z-50 p-2 rounded-xl border border-border bg-card shadow-xl flex items-center gap-1.5 min-w-max"
            >
              {TEXT_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  title={swatch.label}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    applyTextColor(swatch.value)
                  }}
                  className="w-5 h-5 rounded-full border border-border/70 hover:scale-110 transition-transform cursor-pointer flex items-center justify-center text-[10px] font-bold"
                  style={{
                    backgroundColor: swatch.value || 'transparent',
                    color: swatch.value ? '#ffffff' : 'var(--foreground)',
                  }}
                >
                  {!swatch.value && 'A'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-border/60 mx-0.5" />

        {/* Bullet List */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('insertUnorderedList')
          }}
          title="Bullet list"
          className={`${btnBase} ${activeFormats.unorderedList ? btnActive : btnInactive}`}
        >
          <List className="w-3.5 h-3.5" />
        </button>

        {/* Numbered List */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            execCommand('insertOrderedList')
          }}
          title="Numbered list"
          className={`${btnBase} ${activeFormats.orderedList ? btnActive : btnInactive}`}
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>

        {/* Checklist */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            handleToggleChecklist()
          }}
          title="Checklist"
          className={`${btnBase} ${activeFormats.checklist ? btnActive : btnInactive}`}
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-border/60 mx-0.5" />

        {/* Insert / Edit Link */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            handleOpenLinkPicker()
          }}
          title="Insert or edit link"
          className={`${btnBase} ${openPicker === 'link' ? btnActive : btnInactive}`}
        >
          <Link2 className="w-3.5 h-3.5" />
        </button>

        {/* Clear Formatting */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            handleClearFormatting()
          }}
          title="Clear formatting"
          className={`${btnBase} ${btnInactive}`}
        >
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inline Link Editor Bar */}
      {openPicker === 'link' && (
        <div
          data-rich-editor-popover="true"
          className="flex flex-wrap items-center gap-1.5 px-2.5 py-2 border-b border-border/50 bg-muted/40 text-xs"
        >
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleApplyLink()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setOpenPicker(null)
              }
            }}
            placeholder="https://example.com"
            autoFocus
            className="flex-1 min-w-[140px] h-7 px-2 rounded-md border border-border bg-background text-xs text-foreground outline-none focus:border-foreground/40"
          />
          <input
            type="text"
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleApplyLink()
              }
            }}
            placeholder="Link text (optional)"
            className="w-32 h-7 px-2 rounded-md border border-border bg-background text-xs text-foreground outline-none focus:border-foreground/40"
          />
          <button
            type="button"
            onClick={() => handleApplyLink()}
            disabled={!normalizeUrl(linkUrl.trim())}
            className="h-7 px-2 rounded-md bg-foreground text-background text-[11px] font-medium hover:bg-foreground/90 disabled:opacity-40 cursor-pointer flex items-center gap-1"
          >
            <Check className="w-3 h-3" />
            <span>Apply</span>
          </button>
          {editingAnchor && (
            <button
              type="button"
              onClick={() => handleUnlink(editingAnchor)}
              title="Remove link"
              className="h-7 px-2 rounded-md border border-border text-muted-foreground hover:text-destructive hover:bg-destructive/10 text-[11px] cursor-pointer flex items-center gap-1"
            >
              <Unlink className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpenPicker(null)}
            className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Editable Content Area */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={() => {
          updateActiveFormats()
          emitChange()
        }}
        onBlur={emitChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onClick={handleEditorClick}
        style={{
          minHeight: `${resolvedMinHeight}px`,
          maxHeight: `${resolvedMaxHeight}px`,
        }}
        className={`note-rich-editor note-rich-content w-full overflow-y-auto outline-none text-foreground leading-relaxed select-text ${
          variant === 'compact' ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs sm:text-sm'
        }`}
      />

      {/* Active Link Tooltip Pill while Editing */}
      {clickedLinkPill && (
        <div
          data-rich-editor-popover="true"
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-t border-border/50 bg-muted/40 text-[11px] rounded-b-xl"
        >
          <span className="truncate text-muted-foreground max-w-[200px]">
            {clickedLinkPill.href}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                window.open(clickedLinkPill.href, '_blank', 'noopener,noreferrer')
              }
              className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 font-medium flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open link</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenLinkPicker(clickedLinkPill.anchor)}
              className="px-1.5 py-0.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => handleUnlink(clickedLinkPill.anchor)}
              title="Unlink"
              className="p-1 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive cursor-pointer"
            >
              <Unlink className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
