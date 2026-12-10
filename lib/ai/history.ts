import { createClient } from '@/lib/supabase/server'

export interface ChatSessionSummary {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface ChatMessageRecord {
  id: string
  session_id: string
  role: 'user' | 'assistant'
  content: string
  tool_names?: string[] | null
  created_at: string
}

function isMissingTableError(error: any): boolean {
  const code = error?.code
  return code === 'PGRST205' || code === '42P01'
}

export function deriveSessionTitle(text?: string | null): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return 'New Chat'
  if (cleaned.length <= 50) return cleaned
  return `${cleaned.slice(0, 49).trimEnd()}…`
}

export async function listUserChatSessions(
  userId: string,
  limit = 15
): Promise<ChatSessionSummary[]> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('erp_chat_sessions')
      .select('id, title, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(limit)

    if (error) {
      if (!isMissingTableError(error)) {
        console.warn('[AI History] listUserChatSessions error:', error.message)
      }
      return []
    }

    return (data || []) as ChatSessionSummary[]
  } catch (err: any) {
    console.warn('[AI History] listUserChatSessions failed:', err?.message)
    return []
  }
}

export async function getChatSessionMessages(
  userId: string,
  sessionId: string
): Promise<ChatMessageRecord[] | null> {
  try {
    const supabase = await createClient()
    const { data: session, error: sessionErr } = await supabase
      .from('erp_chat_sessions')
      .select('id, user_id')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle()

    if (sessionErr) {
      if (isMissingTableError(sessionErr)) return []
      console.warn('[AI History] getChatSessionMessages session check error:', sessionErr.message)
      return null
    }

    if (!session) {
      return null
    }

    const { data: messages, error: msgErr } = await supabase
      .from('erp_chat_messages')
      .select('id, session_id, role, content, tool_names, created_at')
      .eq('session_id', sessionId)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (msgErr) {
      if (isMissingTableError(msgErr)) return []
      console.warn('[AI History] getChatSessionMessages query error:', msgErr.message)
      return []
    }

    return (messages || []) as ChatMessageRecord[]
  } catch (err: any) {
    console.warn('[AI History] getChatSessionMessages failed:', err?.message)
    return []
  }
}

export async function ensureChatSession(
  userId: string,
  sessionId?: string,
  initialTitle?: string
): Promise<string | null> {
  try {
    const supabase = await createClient()

    if (sessionId) {
      const { data: existing, error: existingErr } = await supabase
        .from('erp_chat_sessions')
        .select('id')
        .eq('id', sessionId)
        .eq('user_id', userId)
        .maybeSingle()

      if (existingErr) {
        if (isMissingTableError(existingErr)) return null
        return null
      }

      if (existing?.id) {
        return existing.id
      }
    }

    const title = deriveSessionTitle(initialTitle)
    const insertPayload: Record<string, any> = {
      user_id: userId,
      title,
    }
    if (sessionId) {
      insertPayload.id = sessionId
    }

    const { data: created, error: createErr } = await supabase
      .from('erp_chat_sessions')
      .insert(insertPayload)
      .select('id')
      .single()

    if (createErr) {
      if (!isMissingTableError(createErr)) {
        console.warn('[AI History] ensureChatSession insert error:', createErr.message)
      }
      return null
    }

    return created?.id || null
  } catch (err: any) {
    console.warn('[AI History] ensureChatSession failed:', err?.message)
    return null
  }
}

export async function saveChatTurn(
  userId: string,
  sessionId: string,
  userText: string,
  assistantText: string,
  toolNames?: string[]
): Promise<boolean> {
  if (!userText.trim() || !assistantText.trim()) {
    return false
  }

  try {
    const ensuredId = await ensureChatSession(userId, sessionId, userText)
    if (!ensuredId) return false

    const supabase = await createClient()
    const now = new Date().toISOString()

    const { error: msgErr } = await supabase.from('erp_chat_messages').insert([
      {
        session_id: ensuredId,
        user_id: userId,
        role: 'user',
        content: userText,
        tool_names: null,
      },
      {
        session_id: ensuredId,
        user_id: userId,
        role: 'assistant',
        content: assistantText,
        tool_names: toolNames && toolNames.length > 0 ? toolNames : null,
      },
    ])

    if (msgErr) {
      if (!isMissingTableError(msgErr)) {
        console.warn('[AI History] saveChatTurn insert error:', msgErr.message)
      }
      return false
    }

    await supabase
      .from('erp_chat_sessions')
      .update({ updated_at: now })
      .eq('id', ensuredId)
      .eq('user_id', userId)

    return true
  } catch (err: any) {
    console.warn('[AI History] saveChatTurn failed:', err?.message)
    return false
  }
}

export async function deleteChatSession(
  userId: string,
  sessionId: string
): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('erp_chat_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId)

    if (error) {
      if (!isMissingTableError(error)) {
        console.warn('[AI History] deleteChatSession error:', error.message)
      }
      return false
    }
    return true
  } catch (err: any) {
    console.warn('[AI History] deleteChatSession failed:', err?.message)
    return false
  }
}
