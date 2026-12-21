import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  sanitizeNoteHtml,
  formatNoteHtmlForDisplay,
  stripNoteHtml,
  isNoteContentEmpty,
  normalizeUrl,
} from '@/lib/notes/rich-text'
import { NoteCard } from '@/components/notes/NoteCard'
import type { PersonalNote } from '@/types/notes'

describe('Personal Notes Rich-Text Utilities', () => {
  it('strips dangerous script tags, event handlers, and javascript: URLs', () => {
    const dirty =
      '<p onclick="alert(1)">Hello <script>alert("xss")</script><a href="javascript:alert(1)">Click</a> <span style="color: #10b981; background-image: url(evil.png)">Safe</span></p>'
    const clean = sanitizeNoteHtml(dirty)

    expect(clean).not.toContain('<script>')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('javascript:')
    expect(clean).not.toContain('background-image')
    expect(clean).toContain('<p>Hello Click <span style="color: #10b981">Safe</span></p>')
  })

  it('preserves allowed formatting tags and safe highlight/text colors', () => {
    const html =
      '<p><b>Bold</b> <i>Italic</i> <u>Under</u> <s>Strike</s> <span style="background-color: rgba(250, 204, 21, 0.32)">Highlight</span></p><ul class="note-checklist"><li class="note-check-item note-check-done">Done</li></ul>'
    const clean = sanitizeNoteHtml(html)

    expect(clean).toContain('<b>Bold</b>')
    expect(clean).toContain('<i>Italic</i>')
    expect(clean).toContain('<u>Under</u>')
    expect(clean).toContain('<s>Strike</s>')
    expect(clean).toContain('background-color: rgba(250, 204, 21, 0.32)')
    expect(clean).toContain('class="note-checklist"')
    expect(clean).toContain('class="note-check-item note-check-done"')
  })

  it('renders legacy plain-text notes with line breaks and auto-linkified URLs', () => {
    const legacy = 'Line one\nCheck https://docs.google.com/document/d/123 and www.webflow.com.'
    const formatted = formatNoteHtmlForDisplay(legacy)

    expect(formatted).toContain('Line one<br>')
    expect(formatted).toContain(
      '<a href="https://docs.google.com/document/d/123" target="_blank" rel="noopener noreferrer">https://docs.google.com/document/d/123</a>'
    )
    expect(formatted).toContain(
      '<a href="https://www.webflow.com/" target="_blank" rel="noopener noreferrer">www.webflow.com</a>.'
    )
  })

  it('strips HTML tags and color styles for search without false positives', () => {
    const formatted =
      '<p><strong>Project</strong> <span style="color: #10b981; background-color: rgba(250, 204, 21, 0.32)">Alpha</span></p>'
    const stripped = stripNoteHtml(formatted)

    expect(stripped).toBe('Project Alpha')
    expect(stripped.toLowerCase()).not.toContain('strong')
    expect(stripped.toLowerCase()).not.toContain('10b981')
    expect(isNoteContentEmpty('<p><br></p>')).toBe(true)
    expect(isNoteContentEmpty(formatted)).toBe(false)
  })

  it('normalizes valid http/https/www URLs and rejects unsafe schemes', () => {
    expect(normalizeUrl('www.example.com')).toBe('https://www.example.com/')
    expect(normalizeUrl('https://triples.erp/notes')).toBe('https://triples.erp/notes')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
  })
})

describe('NoteCard Rich-Text Rendering', () => {
  it('renders sanitized rich HTML and clickable links without inline textarea', () => {
    const note: PersonalNote = {
      id: 'rich-1',
      user_id: 'user-1',
      title: 'Rich Note',
      content:
        '<p><b>Important</b> <span style="background-color: rgba(250, 204, 21, 0.32)">Highlight</span> https://docs.google.com/test</p>',
      is_pinned: false,
      is_archived: false,
      created_at: '2026-12-21T00:00:00Z',
      updated_at: '2026-12-21T00:00:00Z',
    }

    const html = renderToStaticMarkup(
      <NoteCard
        note={note}
        onStartEdit={() => {}}
        onTogglePin={() => {}}
        onDelete={() => {}}
      />
    )

    expect(html).toContain('<b>Important</b>')
    expect(html).toContain('background-color: rgba(250, 204, 21, 0.32)')
    expect(html).toContain('href="https://docs.google.com/test"')
    expect(html).toContain('target="_blank"')
    expect(html).not.toContain('<textarea')
  })
})
