-- Private per-user AI Assistant chat history tables with strict owner-only RLS

CREATE TABLE IF NOT EXISTS public.erp_chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Chat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.erp_chat_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  tool_names TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_chat_sessions_user_updated
  ON public.erp_chat_sessions (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_chat_messages_session_created
  ON public.erp_chat_messages (session_id, created_at ASC);

ALTER TABLE public.erp_chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_chat_messages ENABLE ROW LEVEL SECURITY;

-- Strict private owner-only policies (no Admin/HR override)
CREATE POLICY "Users can select own chat sessions"
  ON public.erp_chat_sessions
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own chat sessions"
  ON public.erp_chat_sessions
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own chat sessions"
  ON public.erp_chat_sessions
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own chat sessions"
  ON public.erp_chat_sessions
  FOR DELETE
  USING (user_id = auth.uid());

CREATE POLICY "Users can select own chat messages"
  ON public.erp_chat_messages
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own chat messages"
  ON public.erp_chat_messages
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own chat messages"
  ON public.erp_chat_messages
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own chat messages"
  ON public.erp_chat_messages
  FOR DELETE
  USING (user_id = auth.uid());
