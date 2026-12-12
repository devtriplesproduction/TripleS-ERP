-- ==============================================================================
-- 20261214000000_create_erp_meetings.sql
-- TripleS ERP — Google Meet & Calendar Integration (Meeting Module)
-- Supports Online (Google Meet) and Offline (In-Person) meetings + OAuth tokens
-- ==============================================================================

-- ==============================================================================
-- TABLE: public.erp_meetings
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.erp_meetings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    meeting_mode TEXT NOT NULL DEFAULT 'ONLINE' CHECK (meeting_mode IN ('ONLINE', 'OFFLINE')),
    status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED')),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    meet_link TEXT,
    location TEXT,

    organizer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organizer_name TEXT NOT NULL,
    organizer_email TEXT NOT NULL,

    participant_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
    external_attendee_emails TEXT[] NOT NULL DEFAULT '{}'::TEXT[],

    department TEXT,
    project_id UUID,
    visibility TEXT NOT NULL DEFAULT 'PARTICIPANTS_ONLY' CHECK (visibility IN ('PARTICIPANTS_ONLY', 'ORGANIZATION')),

    google_event_id TEXT,
    google_calendar_id TEXT,
    google_html_link TEXT,
    synced_with_google BOOLEAN NOT NULL DEFAULT FALSE,
    last_synced_at TIMESTAMPTZ,

    agenda_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_erp_meetings_time_range CHECK (end_time > start_time)
);

-- ==============================================================================
-- TABLE: public.user_google_integrations
-- Stores encrypted Google OAuth 2.0 tokens server-side (AES-256-GCM)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.user_google_integrations (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    google_email TEXT NOT NULL,
    encrypted_access_token TEXT NOT NULL,
    encrypted_refresh_token TEXT NOT NULL,
    token_expires_at TIMESTAMPTZ NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_erp_meetings_start_status
    ON public.erp_meetings(start_time ASC, status);

CREATE INDEX IF NOT EXISTS idx_erp_meetings_organizer_start
    ON public.erp_meetings(organizer_id, start_time ASC);

CREATE INDEX IF NOT EXISTS idx_erp_meetings_visibility_start
    ON public.erp_meetings(visibility, start_time ASC);

CREATE INDEX IF NOT EXISTS idx_erp_meetings_participant_ids
    ON public.erp_meetings USING GIN (participant_ids);

CREATE UNIQUE INDEX IF NOT EXISTS idx_erp_meetings_organizer_google_event
    ON public.erp_meetings(organizer_id, google_event_id)
    WHERE google_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_google_integrations_email
    ON public.user_google_integrations(google_email);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGERS
-- ==============================================================================
DROP TRIGGER IF EXISTS update_erp_meetings_timestamp ON public.erp_meetings;
DROP TRIGGER IF EXISTS update_user_google_integrations_timestamp ON public.user_google_integrations;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_updated_at_column') THEN
    CREATE TRIGGER update_erp_meetings_timestamp
        BEFORE UPDATE ON public.erp_meetings
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column();

    CREATE TRIGGER update_user_google_integrations_timestamp
        BEFORE UPDATE ON public.user_google_integrations
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column();
  ELSIF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_erp_meetings_timestamp
        BEFORE UPDATE ON public.erp_meetings
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();

    CREATE TRIGGER update_user_google_integrations_timestamp
        BEFORE UPDATE ON public.user_google_integrations
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- ==============================================================================
-- HELPER FUNCTION FOR RLS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.is_erp_meeting_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid
      AND lower(trim(coalesce(p.role, ''))) IN ('admin', 'super admin', 'super_admin')
  );
$$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ==============================================================================
ALTER TABLE public.erp_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_google_integrations ENABLE ROW LEVEL SECURITY;

-- erp_meetings SELECT: organizer, participant, organization visibility, or admin
DROP POLICY IF EXISTS erp_meetings_select_policy ON public.erp_meetings;
CREATE POLICY erp_meetings_select_policy ON public.erp_meetings
  FOR SELECT
  USING (
    organizer_id = auth.uid()
    OR auth.uid() = ANY(participant_ids)
    OR visibility = 'ORGANIZATION'
    OR public.is_erp_meeting_admin(auth.uid())
  );

-- erp_meetings INSERT: authenticated user as organizer
DROP POLICY IF EXISTS erp_meetings_insert_policy ON public.erp_meetings;
CREATE POLICY erp_meetings_insert_policy ON public.erp_meetings
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND organizer_id = auth.uid()
  );

-- erp_meetings UPDATE: organizer or admin
DROP POLICY IF EXISTS erp_meetings_update_policy ON public.erp_meetings;
CREATE POLICY erp_meetings_update_policy ON public.erp_meetings
  FOR UPDATE
  USING (
    organizer_id = auth.uid()
    OR public.is_erp_meeting_admin(auth.uid())
  )
  WITH CHECK (
    organizer_id = auth.uid()
    OR public.is_erp_meeting_admin(auth.uid())
  );

-- erp_meetings DELETE: organizer or admin
DROP POLICY IF EXISTS erp_meetings_delete_policy ON public.erp_meetings;
CREATE POLICY erp_meetings_delete_policy ON public.erp_meetings
  FOR DELETE
  USING (
    organizer_id = auth.uid()
    OR public.is_erp_meeting_admin(auth.uid())
  );

-- user_google_integrations: strictly owner-only (tokens are never exposed to other users)
DROP POLICY IF EXISTS user_google_integrations_select_policy ON public.user_google_integrations;
CREATE POLICY user_google_integrations_select_policy ON public.user_google_integrations
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_google_integrations_insert_policy ON public.user_google_integrations;
CREATE POLICY user_google_integrations_insert_policy ON public.user_google_integrations
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_google_integrations_update_policy ON public.user_google_integrations;
CREATE POLICY user_google_integrations_update_policy ON public.user_google_integrations
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_google_integrations_delete_policy ON public.user_google_integrations;
CREATE POLICY user_google_integrations_delete_policy ON public.user_google_integrations
  FOR DELETE
  USING (user_id = auth.uid());
