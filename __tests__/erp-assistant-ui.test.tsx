import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AuthUser } from '@/lib/auth'

const mockSendMessage = vi.fn()
const mockStop = vi.fn()
const mockSetMessages = vi.fn()
const mockRegenerate = vi.fn()
const mockClearError = vi.fn()

const mockUseChatReturn = {
  id: 'chat-1',
  messages: [] as any[],
  sendMessage: mockSendMessage,
  status: 'ready' as 'ready' | 'submitted' | 'streaming' | 'error',
  stop: mockStop,
  setMessages: mockSetMessages,
  error: undefined as Error | undefined,
  regenerate: mockRegenerate,
  clearError: mockClearError,
}

vi.mock('@ai-sdk/react', () => ({
  useChat: () => mockUseChatReturn,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
}))

vi.mock('@/lib/actions/ai-feedback', () => ({
  submitAiFeedbackAction: vi.fn(async () => ({ success: true })),
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: any) => <div>{children}</div>,
  TooltipTrigger: ({ render, children }: any) =>
    render ? React.cloneElement(render, {}, children) : <div>{children}</div>,
  TooltipContent: ({ children }: any) => <span>{children}</span>,
}))

import { ErpAssistantFloatingLauncher } from '@/components/ai/ErpAssistantFloatingLauncher'
import {
  ErpAssistantDrawer,
  SafeMarkdownContent,
  getStarterPromptsForUser,
} from '@/components/ai/ErpAssistantDrawer'

const employeeUser: AuthUser = {
  id: 'emp-1',
  email: 'asha@triples.test',
  role: 'Employee',
  employee_id: 'TSP001',
  employee_name: 'Asha Rao',
  is_hod: false,
  department: 'Development',
}

const hrUser: AuthUser = {
  id: 'hr-1',
  email: 'neha@triples.test',
  role: 'HR',
  employee_id: 'TSP002',
  employee_name: 'Neha Patel',
  is_hod: false,
  department: 'Management',
}

const adminUser: AuthUser = {
  id: 'admin-1',
  email: 'vikram@triples.test',
  role: 'Admin',
  employee_id: 'ADMIN01',
  employee_name: 'Vikram Mehta',
  is_hod: false,
  department: 'Management',
}

describe('ErpAssistantFloatingLauncher & ErpAssistantDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUseChatReturn.messages = []
    mockUseChatReturn.status = 'ready'
    mockUseChatReturn.error = undefined
  })

  it('renders floating pill launcher at bottom-right lazily without mounting drawer dialog initially', () => {
    const html = renderToStaticMarkup(<ErpAssistantFloatingLauncher user={employeeUser} />)

    expect(html).toContain('aria-label="Open Onki AI"')
    expect(html).toContain('Onki AI')
    expect(html).toContain('fill="currentColor"')
    expect(html).toContain('fixed bottom-5 right-5')
    expect(html).toContain('z-40')
    expect(html).toContain('Onki AI (Ctrl+Shift+K)')
    expect(html).not.toContain('role="dialog"')
  })

  it('renders role-appropriate starter chips for Employee, HR, and Admin', () => {
    const empHtml = renderToStaticMarkup(
      <ErpAssistantDrawer user={employeeUser} open={true} onClose={vi.fn()} />
    )
    expect(empHtml).toContain('Onki AI')
    expect(empHtml).toContain('aria-label="Onki AI"')
    expect(empHtml).toContain('fill="currentColor"')
    expect(empHtml).toContain('My upcoming meetings, deadlines &amp; Comp-Off balance')
    expect(empHtml).not.toContain('pending receivables')
    expect(empHtml).not.toContain("Today&#x27;s Sales follow-ups")
    expect(empHtml).not.toContain("Who hasn&#x27;t submitted today&#x27;s EOD")

    const hrPrompts = getStarterPromptsForUser(hrUser)
    expect(hrPrompts.some((p) => p.includes('payroll status'))).toBe(true)
    expect(hrPrompts.some((p) => p.includes('pending receivables'))).toBe(false)

    const adminHtml = renderToStaticMarkup(
      <ErpAssistantDrawer user={adminUser} open={true} onClose={vi.fn()} />
    )
    expect(adminHtml).toContain('Give me a summary of cash flow, bank balance &amp; pending receivables')
    expect(adminHtml).toContain("Today&#x27;s Sales follow-ups &amp; pending feature tickets")
  })

  it('renders internal ERP Markdown links safely as <a> tags and strips unsafe schemes', () => {
    const html = renderToStaticMarkup(
      <SafeMarkdownContent
        content={
          'Submit your report on [EOD Reports](/eod) using `HH.MM` format. Ignore [bad](javascript:alert(1)).'
        }
      />
    )

    expect(html).toContain('<a href="/eod"')
    expect(html).toContain('EOD Reports</a>')
    expect(html).toContain('<code')
    expect(html).toContain('HH.MM</code>')
    expect(html).not.toContain('javascript:')
  })

  it('renders tool activity indicators and assistant message content cleanly', () => {
    mockUseChatReturn.status = 'streaming'
    mockUseChatReturn.messages = [
      {
        id: 'm-1',
        role: 'user',
        parts: [{ type: 'text', text: 'Check my tasks' }],
      },
      {
        id: 'm-2',
        role: 'assistant',
        parts: [
          { type: 'tool-get_my_tasks', toolCallId: 'tc-1', state: 'input-available', input: {} },
          { type: 'text', text: 'You have **2** pending tasks on [My Tasks](/my-tasks).' },
        ],
      },
    ]

    const html = renderToStaticMarkup(
      <ErpAssistantDrawer user={employeeUser} open={true} onClose={vi.fn()} />
    )

    expect(html).toContain('Checking your tasks…')
    expect(html).toContain('<a href="/my-tasks"')
    expect(html).toContain('Stop generating')
    expect(html).toContain('aria-label="Helpful response"')
    expect(html).toContain('aria-label="Unhelpful response"')
    expect(html).toContain('bg-card/95 dark:bg-[#0B0B0D]/95 backdrop-blur-xl')
    expect(html).toContain('bottom-5 right-3 sm:right-5 z-50')
    expect(html).not.toContain('glass-card')
  })

  it('renders friendly error banners for 429 rate limit, invalid API key, and 503 unavailable', () => {
    mockUseChatReturn.error = new Error('429 Too many requests')
    const rateLimitHtml = renderToStaticMarkup(
      <ErpAssistantDrawer user={employeeUser} open={true} onClose={vi.fn()} />
    )
    expect(rateLimitHtml).toContain('rate limit')
    expect(rateLimitHtml).toContain('Retry')

    mockUseChatReturn.error = new Error(
      'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in .env.local and restart the dev server.'
    )
    const invalidKeyHtml = renderToStaticMarkup(
      <ErpAssistantDrawer user={employeeUser} open={true} onClose={vi.fn()} />
    )
    expect(invalidKeyHtml).toContain('Gemini API key is invalid or unauthorized')

    mockUseChatReturn.error = new Error('503 AI Assistant is currently unavailable')
    const unavailableHtml = renderToStaticMarkup(
      <ErpAssistantDrawer user={employeeUser} open={true} onClose={vi.fn()} />
    )
    expect(unavailableHtml).toContain('API key not configured on server')
  })

  it('shows a helpful fallback and Retry button instead of a blank bubble when assistant finishes with no text', () => {
    mockUseChatReturn.status = 'ready'
    mockUseChatReturn.messages = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'check maleehouse' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'tool-get_accounting_summary', state: 'output-available' }] },
    ]

    const html = renderToStaticMarkup(
      <ErpAssistantDrawer user={adminUser} open={true} onClose={vi.fn()} />
    )
    expect(html).toContain('generate a response')
    expect(html).toContain('Retry')
  })
})
