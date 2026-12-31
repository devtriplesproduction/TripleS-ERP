import { NextRequest, NextResponse } from 'next/server'
import { convertToModelMessages, stepCountIs, streamText } from 'ai'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import {
  AI_MODEL_ID,
  assertAiConfigured,
  formatStreamErrorMessage,
  getGeminiApiKey,
} from '@/lib/ai/config'
import { buildErpAssistantSystemPrompt } from '@/lib/ai/erp-context'
import { createErpTools } from '@/lib/ai/tools'
import { checkRateLimitDistributed } from '@/lib/utils/rate-limiter'
import { withApiTiming } from '@/lib/utils/api-timing'
import { saveChatTurn } from '@/lib/ai/history'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 8000

const messagePartSchema = z
  .object({
    type: z.string(),
    text: z.string().max(MAX_MESSAGE_CHARS).optional(),
  })
  .passthrough()

const chatMessageSchema = z
  .object({
    id: z.string().optional(),
    role: z.enum(['user', 'assistant', 'system']),
    content: z.union([z.string().max(MAX_MESSAGE_CHARS), z.array(z.unknown())]).optional(),
    parts: z.array(messagePartSchema).optional(),
  })
  .refine(
    (msg) => {
      if (typeof msg.content === 'string') return msg.content.trim().length > 0
      if (Array.isArray(msg.content)) return msg.content.length > 0
      if (Array.isArray(msg.parts)) return msg.parts.length > 0
      return false
    },
    { message: 'Each message must contain non-empty content or parts.' }
  )

const currentPathSchema = z
  .union([
    z
      .string()
      .max(120)
      .refine(
        (p) =>
          p.startsWith('/') &&
          !p.startsWith('//') &&
          !p.startsWith('/\\') &&
          !p.includes('..'),
        { message: 'Bad Request: Invalid currentPath.' }
      ),
    z.literal(''),
  ])
  .optional()
  .transform((v) => (v ? v : undefined))

// Explicitly parse only `messages`, optional `sessionId`, and optional `currentPath`; any client-supplied userId, role, or tools are ignored.
const chatRequestSchema = z.object({
  sessionId: z
    .union([z.string().uuid(), z.literal('')])
    .optional()
    .transform((v) => (v ? v : undefined)),
  currentPath: currentPathSchema,
  messages: z.array(chatMessageSchema).min(1, 'At least one message is required.'),
})

function normalizeToUIMessages(rawMessages: z.infer<typeof chatMessageSchema>[]) {
  return rawMessages.slice(-MAX_MESSAGES).map((m, idx) => {
    if (Array.isArray(m.parts) && m.parts.length > 0) {
      return {
        id: m.id || `msg-${idx}`,
        role: m.role,
        parts: m.parts,
      }
    }
    const text =
      typeof m.content === 'string'
        ? m.content
        : Array.isArray(m.content)
          ? JSON.stringify(m.content)
          : ''
    return {
      id: m.id || `msg-${idx}`,
      role: m.role,
      parts: [{ type: 'text' as const, text: text.slice(0, MAX_MESSAGE_CHARS) }],
    }
  })
}

export const POST = withApiTiming('/api/chat', async (req: NextRequest) => {
  try {
    // 1. Authentication
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Authentication required' },
        { status: 401 }
      )
    }

    // 2. Configuration check
    const configError = assertAiConfigured()
    if (configError) {
      return NextResponse.json(
        {
          success: false,
          error: 'AI Assistant is currently unavailable. Please contact an administrator.',
        },
        { status: 503 }
      )
    }

    // 3. Rate limiting (20 requests per minute per user)
    const rateLimit = await checkRateLimitDistributed(`ai-chat:${user.id}`, 20, 60 * 1000)
    if (!rateLimit.success) {
      const retryAfter = rateLimit.retryAfterSeconds ?? 60
      return NextResponse.json(
        {
          success: false,
          error: `Too many requests. Please wait ${retryAfter} seconds and try again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(retryAfter) },
        }
      )
    }

    // 4. Payload validation
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, error: 'Bad Request: Invalid JSON body.' },
        { status: 400 }
      )
    }

    const parsed = chatRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Bad Request: Invalid chat payload.',
        },
        { status: 400 }
      )
    }

    // 5. Build user-scoped system prompt & read-only tools strictly from authenticated user
    const currentPath = parsed.data.currentPath
    const [system, tools] = await Promise.all([
      buildErpAssistantSystemPrompt(user, { currentPath }),
      Promise.resolve(createErpTools(user)),
    ])

    const uiMessages = normalizeToUIMessages(parsed.data.messages)
    const sessionId = parsed.data.sessionId
    const latestUserMsg = [...uiMessages].reverse().find((m) => m.role === 'user')
    const latestUserText = latestUserMsg
      ? latestUserMsg.parts
          .filter((p: any) => p?.type === 'text' && typeof p?.text === 'string')
          .map((p: any) => p.text)
          .join('')
      : ''

    const modelMessages = await convertToModelMessages(uiMessages as any, { tools })

    const google = createGoogleGenerativeAI({ apiKey: getGeminiApiKey() })
    const model = google(AI_MODEL_ID)

    const result = streamText({
      model,
      system,
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(10),
      prepareStep: ({ stepNumber }) => {
        // Force a final text synthesis before hitting the step cap so the user never receives an empty response.
        if (stepNumber >= 8) {
          return { toolChoice: 'none' as const, activeTools: [] }
        }
        return undefined
      },
      abortSignal: req.signal,
      onFinish: async ({ text, steps }) => {
        if (!sessionId || !text?.trim() || !latestUserText.trim()) return
        const toolNames = Array.from(
          new Set(
            (steps || [])
              .flatMap((s: any) => s.toolCalls || [])
              .map((tc: any) => tc?.toolName)
              .filter((n: unknown): n is string => typeof n === 'string' && n.length > 0)
          )
        )
        await saveChatTurn(user.id, sessionId, latestUserText, text, toolNames)
      },
      onError: ({ error }) => {
        const msg = error instanceof Error ? error.message : 'Unknown streaming error'
        console.error('[API /api/chat] streamText error:', msg)
      },
    })

    return result.toUIMessageStreamResponse({
      onError: formatStreamErrorMessage,
    }) as unknown as NextResponse
  } catch (err: any) {
    console.error('[API /api/chat] unhandled error:', err?.message || 'Unknown error')
    return NextResponse.json(
      { success: false, error: 'Failed to process chat request.' },
      { status: 500 }
    )
  }
})

export async function HEAD() {
  return new NextResponse(null, { status: 204 })
}
