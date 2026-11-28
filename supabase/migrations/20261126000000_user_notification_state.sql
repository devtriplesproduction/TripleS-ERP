-- ==============================================================================
-- 20261126000000_user_notification_state.sql
-- TripleS ERP — Per-User Notification Read & Soft-Delete State
-- Stores read_at and deleted_at per (user_id, notification_id) so one user's
-- read/clear/delete actions never affect shared content or other users.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_notification_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    notification_id TEXT NOT NULL,
    notification_type TEXT NOT NULL,
    raw_id TEXT NOT NULL,
    read_at TIMESTAMPTZ NULL,
    deleted_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT user_notification_state_user_notif_unique UNIQUE (user_id, notification_id)
);

-- Required composite index for unread badge count & state queries
CREATE INDEX IF NOT EXISTS idx_user_notification_state_user_read_deleted
    ON public.user_notification_state (user_id, read_at, deleted_at);

-- Index for listing non-deleted notifications per user
CREATE INDEX IF NOT EXISTS idx_user_notification_state_user_deleted_created
    ON public.user_notification_state (user_id, deleted_at, created_at DESC);

ALTER TABLE public.user_notification_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notification_state_select_own" ON public.user_notification_state;
CREATE POLICY "user_notification_state_select_own"
    ON public.user_notification_state
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_notification_state_insert_own" ON public.user_notification_state;
CREATE POLICY "user_notification_state_insert_own"
    ON public.user_notification_state
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_notification_state_update_own" ON public.user_notification_state;
CREATE POLICY "user_notification_state_update_own"
    ON public.user_notification_state
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_notification_state_delete_own" ON public.user_notification_state;
CREATE POLICY "user_notification_state_delete_own"
    ON public.user_notification_state
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
