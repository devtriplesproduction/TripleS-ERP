'use server'

import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const feedbackSchema = z.object({
  sessionId: z.string().uuid().optional().nullable(),
  messageIndex: z.number().int().min(0),
  rating: z.enum(['UP', 'DOWN']),
  note: z.string().max(500).optional().nullable(),
  userPromptPreview: z.string().max(500).optional().nullable(),
  assistantReplyPreview: z.string().max(500).optional().nullable(),
})

export async function submitAiFeedbackAction(
  rawInput: z.infer<typeof feedbackSchema>
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' }
    }

    const parsed = feedbackSchema.safeParse(rawInput)
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid feedback payload.',
      }
    }

    const supabase = await createClient()
    const { error } = await supabase.from('ai_chat_feedback').insert({
      user_id: user.id,
      user_role: user.role,
      session_id: parsed.data.sessionId || null,
      message_index: parsed.data.messageIndex,
      rating: parsed.data.rating,
      note: parsed.data.note?.trim() || null,
      user_prompt_preview: parsed.data.userPromptPreview?.slice(0, 500) || null,
      assistant_reply_preview: parsed.data.assistantReplyPreview?.slice(0, 500) || null,
    })

    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return { success: true }
      }
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save feedback.' }
  }
}
