-- ==============================================================================
-- 20261201000000_create_reminders.sql
-- TripleS ERP — Personal Reminders (Admin, HR, and Employees)
-- Dedicated table for scheduled reminders with repeat count, interval,
-- trigger tracking, and strict per-user RLS policies.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    remind_date DATE NOT NULL,
    remind_time TEXT NOT NULL DEFAULT '09:00',
    total_count INTEGER NOT NULL DEFAULT 1 CHECK (total_count >= 1 AND total_count <= 50),
    triggered_count INTEGER NOT NULL DEFAULT 0 CHECK (triggered_count >= 0),
    interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (interval_minutes >= 1 AND interval_minutes <= 10080),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Completed', 'Dismissed')),
    next_trigger_at TIMESTAMPTZ NOT NULL,
    last_triggered_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES FOR HIGH-PERFORMANCE QUERYING
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_reminders_user_id ON public.reminders(user_id);
CREATE INDEX IF NOT EXISTS idx_reminders_user_status ON public.reminders(user_id, status);
CREATE INDEX IF NOT EXISTS idx_reminders_next_trigger ON public.reminders(user_id, status, next_trigger_at);
CREATE INDEX IF NOT EXISTS idx_reminders_remind_date ON public.reminders(remind_date);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGER
-- ==============================================================================
DROP TRIGGER IF EXISTS update_reminders_timestamp ON public.reminders;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_reminders_timestamp
        BEFORE UPDATE ON public.reminders
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) — STRICT PER-USER ISOLATION
-- Every authenticated user (Admin, HR, Employees) manages their own reminders.
-- ==============================================================================
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reminders_select_policy" ON public.reminders;
CREATE POLICY "reminders_select_policy"
    ON public.reminders
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS "reminders_insert_policy" ON public.reminders;
CREATE POLICY "reminders_insert_policy"
    ON public.reminders
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "reminders_update_policy" ON public.reminders;
CREATE POLICY "reminders_update_policy"
    ON public.reminders
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "reminders_delete_policy" ON public.reminders;
CREATE POLICY "reminders_delete_policy"
    ON public.reminders
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());
