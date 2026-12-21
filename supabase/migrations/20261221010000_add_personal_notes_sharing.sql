-- ==============================================================================
-- 20261221010000_add_personal_notes_sharing.sql
-- TripleS ERP — Personal Notes Sharing Support
-- Adds shared_with UUID[] column + GIN index and updates RLS SELECT policy
-- while keeping owner-only INSERT/UPDATE/DELETE isolation.
-- ==============================================================================

ALTER TABLE public.personal_notes
  ADD COLUMN IF NOT EXISTS shared_with UUID[] NOT NULL DEFAULT '{}'::UUID[];

CREATE INDEX IF NOT EXISTS idx_personal_notes_shared_with
  ON public.personal_notes USING GIN (shared_with);

-- SELECT: Owners can view their own notes, and recipients can view notes shared with them
DROP POLICY IF EXISTS "personal_notes_select_policy" ON public.personal_notes;
CREATE POLICY "personal_notes_select_policy"
    ON public.personal_notes
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR auth.uid() = ANY(shared_with));

-- INSERT / UPDATE / DELETE remain strictly owner-only (auth.uid() = user_id)
DROP POLICY IF EXISTS "personal_notes_insert_policy" ON public.personal_notes;
CREATE POLICY "personal_notes_insert_policy"
    ON public.personal_notes
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "personal_notes_update_policy" ON public.personal_notes;
CREATE POLICY "personal_notes_update_policy"
    ON public.personal_notes
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "personal_notes_delete_policy" ON public.personal_notes;
CREATE POLICY "personal_notes_delete_policy"
    ON public.personal_notes
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
