'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import {
  AlertCircle,
  Check,
  Copy,
  History,
  Loader2,
  RotateCcw,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import type { AuthUser } from '@/lib/auth'
import { canAccessAccounting, canAccessSales } from '@/config/rbac'
import { getISTDateString } from '@/lib/utils/time'
import { dedupedFetchJson, invalidateClientFetchCache } from '@/lib/utils/client-fetch-cache'
import { submitAiFeedbackAction } from '@/lib/actions/ai-feedback'
import { OnkiIcon } from './OnkiIcon'

interface ErpAssistantDrawerProps {
  user: AuthUser
  open: boolean
  onClose: () => void
}

const TOOL_LABELS: Record<string, string> = {
  get_my_tasks: 'Checking your tasks…',
  get_my_projects: 'Checking your projects…',
  get_my_attendance_summary: 'Fetching attendance summary…',
  get_my_compoff_and_leaves: 'Checking Comp-Off & leave status…',
  get_my_payroll_summary: 'Fetching your payroll summary…',
  get_my_eod_status: 'Checking your EOD status…',
  get_my_quick_tasks_and_upscaling: 'Checking Quick Tasks & Upscaling…',
  get_announcements_and_holidays: 'Checking announcements & holidays…',
  get_hr_operations_overview: 'Checking HR operations overview…',
  get_employee_directory_lookup: 'Searching employee directory…',
  get_org_upscaling_audit_summary: 'Checking organization Upscaling audit…',
  get_team_projects_and_tasks_overview: 'Checking team projects & tasks…',
  get_org_payroll_summary: 'Fetching organization payroll summary…',
  get_time_tracking_today_overview: 'Checking today’s time tracking…',
  get_accounting_summary: 'Fetching accounting summary…',
  get_retainer_contracts: 'Checking retainer contracts…',
  get_accounting_quotations_and_invoices: 'Checking quotations, receipts & invoices…',
  get_accounting_services_and_subservices: 'Checking accounting services…',
  get_accounting_campaigns_summary: 'Checking accounting campaigns…',
  get_accounting_treasury_summary: 'Checking petty cash, loans & investments…',
  get_accounting_bank_accounts_and_transactions: 'Checking bank accounts & transactions…',
  get_sales_crm_summary: 'Checking Sales CRM pipeline…',
  get_my_upcoming_meetings: 'Checking upcoming meetings & shoots…',
  get_upcoming_deadlines: 'Checking upcoming deadlines…',
  get_support_tickets_summary: 'Checking feature & bug tickets…',
  get_today_birthdays: 'Checking today’s birthdays…',
  get_my_notes_and_shared_notes: 'Searching your notes…',
  query_projects_and_services: 'Searching projects & assigned services…',
  get_clients_directory_summary: 'Checking clients directory…',
  get_content_management_summary: 'Checking Content Management…',
  get_security_audit_summary: 'Checking security audit logs…',
  create_personal_reminder_or_quick_task: 'Creating personal item…',
}

export function getStarterPromptsForUser(user: AuthUser): string[] {
  const prompts = [
    'My upcoming meetings, deadlines & Comp-Off balance',
    'What are my pending or overdue tasks today?',
    'Show my attendance & EOD summary for this month',
    'How do EOD hours & Part-Time/Full-Time rules work?',
  ]

  if (user.role === 'Admin' || user.role === 'HR') {
    prompts.push(
      "Who hasn't submitted today's EOD and how many leaves are pending?",
      'Show current month payroll status & Upscaling compliance'
    )
  }

  if (canAccessSales(user)) {
    prompts.push("Today's Sales follow-ups & pending feature tickets")
  }

  if (canAccessAccounting(user)) {
    prompts.push('Give me a summary of cash flow, bank balance & pending receivables')
  }

  return prompts
}

function getFriendlyErrorMessage(error: Error): string {
  const msg = (error.message || '').trim()
  const lower = msg.toLowerCase()

  if (
    lower.includes('gemini_api_key') ||
    lower.includes('api key is invalid') ||
    lower.includes('api_key_invalid')
  ) {
    return msg
  }
  if (
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    msg.includes('429')
  ) {
    return 'You have reached the AI quota or chat rate limit. Please wait a moment and retry.'
  }
  if (msg.includes('401') || lower.includes('authentication required') || lower.includes('session')) {
    return 'Your session has expired. Please sign in again to continue.'
  }
  if (lower.includes('gemini model') || msg.includes('404')) {
    return msg || 'Configured Gemini model is unavailable. Try setting GEMINI_MODEL in .env.local.'
  }
  if (msg.includes('503') || lower.includes('not configured') || lower.includes('currently unavailable')) {
    return 'AI Assistant is currently unavailable (API key not configured on server).'
  }
  return msg || 'Something went wrong while contacting the assistant.'
}

function isSafeInternalPath(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\')
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g
  const parts = text.split(tokenRegex)

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`

    if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
      const splitIdx = part.indexOf('](')
      const label = part.slice(1, splitIdx)
      const href = part.slice(splitIdx + 2, -1).trim()
      if (isSafeInternalPath(href)) {
        return (
          <Link
            key={key}
            href={href}
            className="font-medium underline underline-offset-2 text-foreground hover:opacity-80"
          >
            {label}
          </Link>
        )
      }
      if (href.startsWith('https://') || href.startsWith('http://')) {
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline underline-offset-2 text-foreground hover:opacity-80"
          >
            {label}
          </a>
        )
      }
      return <span key={key}>{label}</span>
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-muted/80 border border-border/50 font-mono text-[11px] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      )
    }

    return <React.Fragment key={key}>{part}</React.Fragment>
  })
}

export function SafeMarkdownContent({ content }: { content: string }) {
  const lines = content.split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Markdown table block
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim())
        i++
      }
      const parseRow = (row: string) =>
        row
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())

      const headers = parseRow(tableLines[0])
      const bodyRows = tableLines.slice(2).map(parseRow)

      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-border/60">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-muted/50 border-b border-border/60">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2 py-1.5 text-left font-semibold text-foreground">
                    {renderInlineMarkdown(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="border-b last:border-b-0 border-border/40">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2 py-1.5 text-foreground/90">
                      {renderInlineMarkdown(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Bullet list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 ml-4 list-disc space-y-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item, `ul-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 ml-4 list-decimal space-y-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item, `ol-${i}-${idx}`)}
            </li>
          ))}
        </ol>
      )
      continue
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      blocks.push(
        <p key={`h-${i}`} className="font-semibold text-foreground mt-2 mb-1">
          {renderInlineMarkdown(headingMatch[2], `h-${i}`)}
        </p>
      )
      i++
      continue
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed my-1">
        {renderInlineMarkdown(trimmed, `p-${i}`)}
      </p>
    )
    i++
  }

  return <div className="text-[13px] text-foreground/90 space-y-0.5 break-words">{blocks}</div>
}

function getMessageText(message: UIMessage): string {
  if (!Array.isArray(message.parts)) return ''
  return message.parts
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text' && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
}

function getActiveToolActivities(message: UIMessage): string[] {
  if (!Array.isArray(message.parts)) return []
  const labels: string[] = []
  for (const part of message.parts as any[]) {
    const isToolPart =
      typeof part?.type === 'string' &&
      (part.type.startsWith('tool-') || part.type === 'dynamic-tool')
    if (!isToolPart) continue
    const state = part.state
    if (state === 'output-available' || state === 'output-error') continue
    const toolName =
      part.toolName || (part.type.startsWith('tool-') ? part.type.slice(5) : '')
    const label = TOOL_LABELS[toolName] || 'Checking ERP data…'
    if (!labels.includes(label)) {
      labels.push(label)
    }
  }
  return labels
}

interface ChatSessionItem {
  id: string
  title: string
  created_at: string
  updated_at: string
}

function createSessionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return '00000000-0000-4000-8000-000000000000'.replace(/[0]/g, () =>
    Math.floor(Math.random() * 16).toString(16)
  )
}

function formatRelativeISTDate(isoString: string): string {
  const dateObj = new Date(isoString)
  if (isNaN(dateObj.getTime())) return ''
  const itemIST = getISTDateString(dateObj)
  const todayIST = getISTDateString()
  if (itemIST === todayIST) return 'Today'

  const yesterdayDate = new Date(todayIST + 'T00:00:00Z')
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1)
  const yesterdayIST = yesterdayDate.toISOString().slice(0, 10)
  if (itemIST === yesterdayIST) return 'Yesterday'

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(dateObj)
}

export function ErpAssistantDrawer({ user, open, onClose }: ErpAssistantDrawerProps) {
  const pathname = usePathname() || undefined
  const [input, setInput] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string>(() => createSessionUuid())
  const [showHistory, setShowHistory] = useState(false)
  const [sessions, setSessions] = useState<ChatSessionItem[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [feedbackMap, setFeedbackMap] = useState<Record<string, 'UP' | 'DOWN'>>({})
  const [downNoteTarget, setDownNoteTarget] = useState<string | null>(null)
  const [downNoteText, setDownNoteText] = useState('')
  const scrollEndRef = useRef<HTMLDivElement | null>(null)

  const transport = useMemo(
    () => new DefaultChatTransport({ api: '/api/chat' }),
    []
  )

  const {
    messages,
    sendMessage,
    status,
    stop,
    setMessages,
    error,
    regenerate,
    clearError,
  } = useChat({ transport })

  const isStreaming = status === 'submitted' || status === 'streaming'
  const starterPrompts = useMemo(() => getStarterPromptsForUser(user), [user])

  const loadSessions = async () => {
    setLoadingHistory(true)
    try {
      const json = await dedupedFetchJson<{ sessions?: any[] }>('/api/chat/sessions', 10_000)
      if (Array.isArray(json?.sessions)) {
        setSessions(json.sessions)
      }
    } catch {
      // Ignore history fetch errors
    } finally {
      setLoadingHistory(false)
    }
  }

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, status, open])

  if (!open) return null

  const handleToggleHistory = () => {
    const next = !showHistory
    setShowHistory(next)
    if (next) {
      void loadSessions()
    }
  }

  const handleSelectSession = async (selectedId: string) => {
    try {
      const res = await fetch(`/api/chat/sessions/${selectedId}`)
      if (!res.ok) return
      const json = await res.json()
      const loaded = Array.isArray(json?.messages) ? json.messages : []
      setSessionId(selectedId)
      setMessages(
        loaded.map((m: any) => ({
          id: m.id,
          role: m.role,
          parts: [{ type: 'text', text: m.content }],
        }))
      )
      setShowHistory(false)
    } catch {
      // Ignore load errors
    }
  }

  const handleDeleteSession = async (e: React.MouseEvent, targetId: string) => {
    e.stopPropagation()
    try {
      const res = await fetch(`/api/chat/sessions/${targetId}`, { method: 'DELETE' })
      if (res.ok) {
        invalidateClientFetchCache('/api/chat/sessions')
        setSessions((prev) => prev.filter((s) => s.id !== targetId))
        if (targetId === sessionId) {
          setSessionId(createSessionUuid())
          setMessages([])
        }
      }
    } catch {
      // Ignore delete errors
    }
  }

  const handleSendText = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isStreaming) return
    invalidateClientFetchCache('/api/chat/sessions')
    if (error) clearError()
    setInput('')
    setShowHistory(false)
    await sendMessage({ text: trimmed }, { body: { sessionId, currentPath: pathname } })
  }

  const handleFeedback = async (
    msgIndex: number,
    msgId: string,
    rating: 'UP' | 'DOWN',
    assistantText: string,
    note?: string
  ) => {
    setFeedbackMap((prev) => ({ ...prev, [msgId]: rating }))
    if (rating === 'DOWN' && note === undefined) {
      setDownNoteTarget(msgId)
      setDownNoteText('')
    } else {
      setDownNoteTarget(null)
      setDownNoteText('')
    }

    const prevUserMsg = [...messages.slice(0, msgIndex)].reverse().find((m) => m.role === 'user')
    const userPromptPreview = prevUserMsg ? getMessageText(prevUserMsg).slice(0, 500) : null

    await submitAiFeedbackAction({
      sessionId,
      messageIndex: msgIndex,
      rating,
      note: note ?? null,
      userPromptPreview,
      assistantReplyPreview: assistantText.slice(0, 500),
    }).catch(() => null)
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await handleSendText(input)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSendText(input)
    }
  }

  const handleResetChat = () => {
    if (isStreaming) stop()
    if (error) clearError()
    setSessionId(createSessionUuid())
    setMessages([])
    setShowHistory(false)
  }

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <>
      <div
        className="sm:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Onki AI"
        className="fixed bottom-5 right-3 sm:right-5 z-50 w-[calc(100vw-1.5rem)] sm:w-[420px] h-[min(640px,82dvh)] rounded-2xl bg-card/95 dark:bg-[#0B0B0D]/95 backdrop-blur-xl border border-border/80 shadow-2xl flex flex-col overflow-hidden max-sm:inset-x-0 max-sm:bottom-0 max-sm:right-0 max-sm:w-full max-sm:h-[88dvh] max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:bg-card max-sm:dark:bg-[#0B0B0D] max-sm:pb-[env(safe-area-inset-bottom)]"
      >
      {/* Header */}
      <div className="bg-card dark:bg-[#111114]/98 border-b border-border/70 px-4 py-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg glass-active border border-border/60 flex items-center justify-center shrink-0">
            <OnkiIcon className="h-4 w-4 text-foreground" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground truncate">
                Onki AI
              </h2>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-muted text-muted-foreground border border-border/60 shrink-0">
                {user.role}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              Read-only ERP insights &amp; policy guide
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleToggleHistory}
            title="Chat History"
            aria-label="Chat History"
            aria-expanded={showHistory}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showHistory
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-accent'
            }`}
          >
            <History className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleResetChat}
            title="New Chat"
            aria-label="New Chat"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Assistant"
            aria-label="Close Assistant"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Collapsible History Switcher */}
      {showHistory && (
        <div className="border-b border-border/70 bg-muted/90 dark:bg-[#121215]/95 px-3 py-2.5 max-h-52 overflow-y-auto shrink-0 space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground px-1">
            Recent Chats
          </p>
          {loadingHistory ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground px-1 py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading history…
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-muted-foreground px-1 py-2">
              No saved chat sessions yet.
            </p>
          ) : (
            <div className="space-y-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => void handleSelectSession(s.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      void handleSelectSession(s.id)
                    }
                  }}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                    s.id === sessionId
                      ? 'bg-accent text-foreground font-medium'
                      : 'hover:bg-accent/60 text-foreground/90'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{s.title}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatRelativeISTDate(s.updated_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteSession(e, s.id)}
                    aria-label={`Delete chat ${s.title}`}
                    title="Delete chat"
                    className="p-1 rounded text-muted-foreground hover:text-destructive transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="rounded-xl border border-border/70 bg-muted/70 dark:bg-zinc-900/90 p-3">
              <p className="text-xs font-medium text-foreground">
                Hi {user.employee_name?.split(' ')[0] || 'there'}!
              </p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Ask me about your tasks, attendance, EOD reports, Comp-Off, payroll, holidays, or company policies.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground px-1">
                Quick Starters
              </p>
              <div className="flex flex-col gap-1.5">
                {starterPrompts.map((prompt, idx) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSendText(prompt)}
                    className={`text-left text-xs px-3 py-2.5 sm:py-2 rounded-xl border border-border/70 bg-muted/60 hover:bg-accent dark:bg-zinc-900/80 dark:hover:bg-zinc-800 text-foreground transition-colors cursor-pointer ${
                      idx >= 4 ? 'hidden sm:block' : ''
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg, msgIndex) => {
            const isUser = msg.role === 'user'
            const text = getMessageText(msg)
            const toolActivities = isUser ? [] : getActiveToolActivities(msg)

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                {isUser ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-[13px] bg-primary text-primary-foreground border border-primary/20 whitespace-pre-wrap break-words shadow-xs">
                    {text}
                  </div>
                ) : (
                  <div className="w-full rounded-2xl rounded-bl-sm px-3.5 py-2.5 border border-border/70 bg-muted/80 dark:bg-zinc-900/95 space-y-2">
                    {toolActivities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {toolActivities.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/70 px-2 py-0.5 rounded-full border border-border/50"
                          >
                            <Loader2 className="h-3 w-3 animate-spin" />
                            {label}
                          </span>
                        ))}
                      </div>
                    )}

                    {text ? (
                      <SafeMarkdownContent content={text} />
                    ) : isStreaming && toolActivities.length === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Thinking…
                      </span>
                    ) : !isStreaming && toolActivities.length === 0 ? (
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          I couldn&apos;t generate a response for that request. Please try again.
                        </span>
                        <button
                          type="button"
                          onClick={() => void regenerate()}
                          className="font-medium underline underline-offset-2 text-foreground hover:opacity-80 shrink-0 cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : null}

                    {text && (
                      <div className="space-y-1.5 pt-1 border-t border-border/40">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleFeedback(msgIndex, msg.id, 'UP', text)}
                              aria-label="Helpful response"
                              title="Helpful"
                              className={`p-1 rounded transition-colors cursor-pointer ${
                                feedbackMap[msg.id] === 'UP'
                                  ? 'text-foreground bg-accent'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <ThumbsUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleFeedback(msgIndex, msg.id, 'DOWN', text)}
                              aria-label="Unhelpful response"
                              title="Not helpful"
                              className={`p-1 rounded transition-colors cursor-pointer ${
                                feedbackMap[msg.id] === 'DOWN'
                                  ? 'text-destructive bg-destructive/10'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <ThumbsDown className="h-3 w-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, text)}
                            aria-label="Copy response"
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                        {downNoteTarget === msg.id && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={downNoteText}
                              onChange={(e) => setDownNoteText(e.target.value)}
                              placeholder="What went wrong? (optional)"
                              aria-label="Feedback note"
                              className="flex-1 rounded-md border border-border/70 bg-background/80 px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void handleFeedback(msgIndex, msg.id, 'DOWN', text, downNoteText)
                              }
                              className="px-2 py-1 rounded-md bg-accent text-[11px] font-medium text-foreground hover:opacity-90 cursor-pointer"
                            >
                              Send
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 flex items-start justify-between gap-2"
          >
            <div className="flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{getFriendlyErrorMessage(error)}</span>
            </div>
            <button
              type="button"
              onClick={() => void regenerate()}
              className="text-xs font-medium underline underline-offset-2 text-destructive hover:opacity-80 shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleFormSubmit}
        className="bg-card dark:bg-[#111114]/98 border-t border-border/70 p-3 flex items-end gap-2 shrink-0"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Onki AI…"
          rows={1}
          aria-label="Chat message"
          className="flex-1 resize-none rounded-xl border border-border/80 bg-background dark:bg-zinc-950/90 px-3 py-2.5 sm:py-2 min-h-[40px] text-xs text-foreground placeholder:text-muted-foreground placeholder:truncate focus:outline-none focus:ring-2 focus:ring-ring max-h-28"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={() => stop()}
            aria-label="Stop generating"
            title="Stop generating"
            className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl border border-border/70 bg-muted hover:bg-accent flex items-center justify-center text-foreground transition-colors shrink-0 cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            title="Send message"
            className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl glass-active border border-border/70 flex items-center justify-center text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-opacity shrink-0 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </aside>
    </>
  )
}
