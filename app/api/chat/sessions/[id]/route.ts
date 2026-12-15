import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { deleteChatSession, getChatSessionMessages } from '@/lib/ai/history'
import { withApiTiming } from '@/lib/utils/api-timing'

export const dynamic = 'force-dynamic'

const uuidSchema = z.string().uuid()

export const GET = withApiTiming(
  '/api/chat/sessions/[id]',
  async (_req: NextRequest, context: { params: Promise<{ id: string }> }) => {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Authentication required' },
        { status: 401 }
      )
    }

    const { id } = await context.params
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { success: false, error: 'Bad Request: Invalid session ID' },
        { status: 400 }
      )
    }

    const messages = await getChatSessionMessages(user.id, id)
    if (messages === null) {
      return NextResponse.json(
        { success: false, error: 'Chat session not found' },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true, messages }, { status: 200 })
  }
)

export const DELETE = withApiTiming(
  '/api/chat/sessions/[id]',
  async (_req: NextRequest, context: { params: Promise<{ id: string }> }) => {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Authentication required' },
        { status: 401 }
      )
    }

    const { id } = await context.params
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { success: false, error: 'Bad Request: Invalid session ID' },
        { status: 400 }
      )
    }

    const deleted = await deleteChatSession(user.id, id)
    return NextResponse.json({ success: deleted }, { status: 200 })
  }
)
