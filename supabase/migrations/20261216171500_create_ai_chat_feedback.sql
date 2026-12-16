-- Onki AI response feedback table with strict user-scoped RLS

CREATE TABLE IF NOT EXISTS public.ai_chat_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL,
  session_id UUID,
  message_index INTEGER NOT NULL CHECK (message_index >= 0),
  rating TEXT NOT NULL CHECK (rating IN ('UP', 'DOWN')),
  note TEXT,
  user_prompt_preview TEXT,
  assistant_reply_preview TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_feedback_user_created
  ON public.ai_chat_feedback (user_id, created_at DESC);

ALTER TABLE public.ai_chat_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert own ai chat feedback"
  ON public.ai_chat_feedback
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can select own ai chat feedback"
  ON public.ai_chat_feedback
  FOR SELECT
  USING (user_id = auth.uid());
