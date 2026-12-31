import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { AuthUser } from '@/lib/auth'

const mockGetCurrentUser = vi.fn()
const mockAssertAiConfigured = vi.fn()
const mockGetGeminiApiKey = vi.fn()
const mockCheckRateLimitDistributed = vi.fn()
const mockBuildErpAssistantSystemPrompt = vi.fn()
const mockCreateErpTools = vi.fn()
const mockStreamText = vi.fn()
const mockConvertToModelMessages = vi.fn()
const mockStepCountIs = vi.fn((n: number) => `stepCountIs(${n})`)
const mockToUIMessageStreamResponse = vi.fn(() =>
  new Response('data: {"type":"text-delta","textDelta":"Hi"}\n\n', {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
)

vi.mock('@/lib/auth', () => ({
  getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
}))

vi.mock('@/lib/ai/config', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ai/config')>('@/lib/ai/config')
  return {
    AI_MODEL_ID: 'gemini-3.5-flash-lite',
    assertAiConfigured: (...args: any[]) => mockAssertAiConfigured(...args),
    getGeminiApiKey: (...args: any[]) => mockGetGeminiApiKey(...args),
    formatStreamErrorMessage: actual.formatStreamErrorMessage,
  }
})

vi.mock('@/lib/utils/rate-limiter', () => ({
  checkRateLimitDistributed: (...args: any[]) => mockCheckRateLimitDistributed(...args),
}))

vi.mock('@/lib/ai/erp-context', () => ({
  buildErpAssistantSystemPrompt: (...args: any[]) => mockBuildErpAssistantSystemPrompt(...args),
}))

vi.mock('@/lib/ai/tools', () => ({
  createErpTools: (...args: any[]) => mockCreateErpTools(...args),
}))

vi.mock('@ai-sdk/google', () => ({
  createGoogleGenerativeAI: vi.fn(() => (modelId: string) => ({ provider: 'google', modelId })),
}))

vi.mock('ai', () => ({
  streamText: (...args: any[]) => mockStreamText(...args),
  convertToModelMessages: (...args: any[]) => mockConvertToModelMessages(...args),
  stepCountIs: (n: number) => mockStepCountIs(n),
}))

import { POST } from '@/app/api/chat/route'
import { formatStreamErrorMessage } from '@/lib/ai/config'

const authenticatedEmployee: AuthUser = {
  id: 'emp-user-1',
  email: 'asha@triples.test',
  role: 'Employee',
  employee_id: 'TSP001',
  employee_name: 'Asha Rao',
  is_hod: false,
  department: 'Development',
}

function makeChatRequest(body: unknown, rawText?: string): NextRequest {
  return new NextRequest('http://localhost:3000/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawText !== undefined ? rawText : JSON.stringify(body),
  })
}

describe('POST /api/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentUser.mockResolvedValue(authenticatedEmployee)
    mockAssertAiConfigured.mockReturnValue(null)
    mockGetGeminiApiKey.mockReturnValue('test-gemini-key')
    mockCheckRateLimitDistributed.mockResolvedValue({ success: true, remaining: 19 })
    mockBuildErpAssistantSystemPrompt.mockResolvedValue('SYSTEM_PROMPT_FOR_ASHA')
    mockCreateErpTools.mockReturnValue({ get_my_tasks: { description: 'tasks' } })
    mockConvertToModelMessages.mockResolvedValue([{ role: 'user', content: 'Hello' }])
    mockStreamText.mockReturnValue({
      toUIMessageStreamResponse: mockToUIMessageStreamResponse,
    })
  })

  it('returns 401 when unauthenticated', async () => {
    mockGetCurrentUser.mockResolvedValueOnce(null)

    const res = await POST(makeChatRequest({ messages: [{ role: 'user', content: 'Hi' }] }))
    const json = await res.json()

    expect(res.status).toBe(401)
    expect(json.success).toBe(false)
    expect(mockStreamText).not.toHaveBeenCalled()
  })

  it('returns 503 when GEMINI_API_KEY is missing without calling streamText', async () => {
    mockAssertAiConfigured.mockReturnValueOnce('AI Assistant is not configured: GEMINI_API_KEY is missing')

    const res = await POST(makeChatRequest({ messages: [{ role: 'user', content: 'Hi' }] }))
    const json = await res.json()

    expect(res.status).toBe(503)
    expect(json.success).toBe(false)
    expect(json.error).not.toContain('GEMINI_API_KEY')
    expect(mockStreamText).not.toHaveBeenCalled()
  })

  it('returns 429 when rate limit is exceeded', async () => {
    mockCheckRateLimitDistributed.mockResolvedValueOnce({
      success: false,
      remaining: 0,
      retryAfterSeconds: 42,
    })

    const res = await POST(makeChatRequest({ messages: [{ role: 'user', content: 'Hi' }] }))
    const json = await res.json()

    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('42')
    expect(json.success).toBe(false)
    expect(mockStreamText).not.toHaveBeenCalled()
  })

  it('returns 400 for invalid JSON or empty messages array', async () => {
    const badJsonRes = await POST(makeChatRequest(null, '{not-valid-json'))
    expect(badJsonRes.status).toBe(400)

    const emptyMsgsRes = await POST(makeChatRequest({ messages: [] }))
    expect(emptyMsgsRes.status).toBe(400)

    const emptyTextRes = await POST(
      makeChatRequest({ messages: [{ role: 'user', content: '   ' }] })
    )
    expect(emptyTextRes.status).toBe(400)
    expect(mockStreamText).not.toHaveBeenCalled()
  })

  it('derives system prompt and tools strictly from getCurrentUser() and streams response', async () => {
    const res = await POST(
      makeChatRequest({
        userId: 'spoofed-admin-id',
        role: 'Admin',
        tools: { get_accounting_summary: true },
        messages: [
          {
            id: 'm1',
            role: 'user',
            parts: [{ type: 'text', text: 'What is my EOD status?' }],
          },
        ],
      })
    )

    expect(res.status).toBe(200)
    expect(mockCheckRateLimitDistributed).toHaveBeenCalledWith('ai-chat:emp-user-1', 20, 60000)
    expect(mockBuildErpAssistantSystemPrompt).toHaveBeenCalledWith(authenticatedEmployee, {
      currentPath: undefined,
    })
    expect(mockCreateErpTools).toHaveBeenCalledWith(authenticatedEmployee)
    expect(mockStreamText).toHaveBeenCalledTimes(1)

    const streamArgs = mockStreamText.mock.calls[0][0]
    expect(streamArgs.system).toBe('SYSTEM_PROMPT_FOR_ASHA')
    expect(streamArgs.tools).toEqual({ get_my_tasks: { description: 'tasks' } })
    expect(streamArgs.stopWhen).toBe('stepCountIs(10)')
    expect(streamArgs.abortSignal).toBeDefined()
    expect(mockToUIMessageStreamResponse).toHaveBeenCalledWith({
      onError: formatStreamErrorMessage,
    })
  })

  it('maps stream errors to actionable user-facing messages and redacts API keys', () => {
    expect(formatStreamErrorMessage(new Error('RESOURCE_EXHAUSTED: 429 quota exceeded'))).toBe(
      'AI quota/rate limit reached. Please wait a moment and try again.'
    )
    expect(formatStreamErrorMessage(new Error('API_KEY_INVALID: API key not valid'))).toBe(
      'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in .env.local and restart the dev server.'
    )
    expect(formatStreamErrorMessage(new Error('404 models/gemini-x is not found'))).toBe(
      'Configured Gemini model is unavailable. Try setting GEMINI_MODEL in .env.local.'
    )
    const redacted = formatStreamErrorMessage(new Error('Failed with key AIzaSySecret123456'))
    expect(redacted).not.toContain('AIzaSySecret123456')
    expect(redacted).toContain('[REDACTED]')
  })

  it('validates currentPath and forwards safe relative paths to buildErpAssistantSystemPrompt', async () => {
    const badPathRes = await POST(
      makeChatRequest({
        currentPath: '//evil.example.com',
        messages: [{ role: 'user', content: 'Summarize this page' }],
      })
    )
    expect(badPathRes.status).toBe(400)

    const goodPathRes = await POST(
      makeChatRequest({
        currentPath: '/projects/abc',
        messages: [{ role: 'user', content: 'Summarize this page' }],
      })
    )
    expect(goodPathRes.status).toBe(200)
    expect(mockBuildErpAssistantSystemPrompt).toHaveBeenCalledWith(authenticatedEmployee, {
      currentPath: '/projects/abc',
    })
  })
})
