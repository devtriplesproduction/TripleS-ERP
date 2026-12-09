-- ==============================================================================
-- 20261209141500_create_upscaling_checklist.sql
-- TripleS ERP — Date-Wise Learning Checklist for Upscaling Module
-- Allows topic owners to plan and check/uncheck date-wise tasks throughout
-- the month. HR & Admin have strictly read-only visibility in Audit view.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.upscaling_checklist_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.upscaling_items(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_date DATE NOT NULL,
    title TEXT NOT NULL,
    is_completed BOOLEAN NOT NULL DEFAULT false,
    completed_at TIMESTAMPTZ,
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_upscaling_checklist_item_date
    ON public.upscaling_checklist_items(item_id, target_date ASC, order_index ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_upscaling_checklist_user
    ON public.upscaling_checklist_items(user_id, target_date);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGER
-- ==============================================================================
DROP TRIGGER IF EXISTS update_upscaling_checklist_timestamp ON public.upscaling_checklist_items;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_updated_at_column') THEN
    CREATE TRIGGER update_upscaling_checklist_timestamp
        BEFORE UPDATE ON public.upscaling_checklist_items
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column();
  ELSIF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'update_timestamp_column') THEN
    CREATE TRIGGER update_upscaling_checklist_timestamp
        BEFORE UPDATE ON public.upscaling_checklist_items
        FOR EACH ROW
        EXECUTE FUNCTION update_timestamp_column();
  END IF;
END $$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- SELECT: owner (user_id = auth.uid()), Admin/Super Admin (all), HR (Employee/Manager + own)
-- INSERT / UPDATE / DELETE: STRICTLY owner-only (user_id = auth.uid())
-- Neither HR nor Admin can mutate another user's checklist items.
-- ==============================================================================
ALTER TABLE public.upscaling_checklist_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "upscaling_checklist_select_policy" ON public.upscaling_checklist_items;
CREATE POLICY "upscaling_checklist_select_policy"
    ON public.upscaling_checklist_items
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles actor
            WHERE actor.id = auth.uid()
              AND actor.role IN ('Admin', 'Super Admin')
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles actor
                WHERE actor.id = auth.uid()
                  AND actor.role = 'HR'
            )
            AND EXISTS (
                SELECT 1 FROM public.profiles target
                WHERE target.id = upscaling_checklist_items.user_id
                  AND target.role IN ('Employee', 'Manager')
            )
        )
    );

DROP POLICY IF EXISTS "upscaling_checklist_insert_policy" ON public.upscaling_checklist_items;
CREATE POLICY "upscaling_checklist_insert_policy"
    ON public.upscaling_checklist_items
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.upscaling_items parent
            WHERE parent.id = upscaling_checklist_items.item_id
              AND parent.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "upscaling_checklist_update_policy" ON public.upscaling_checklist_items;
CREATE POLICY "upscaling_checklist_update_policy"
    ON public.upscaling_checklist_items
    FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "upscaling_checklist_delete_policy" ON public.upscaling_checklist_items;
CREATE POLICY "upscaling_checklist_delete_policy"
    ON public.upscaling_checklist_items
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid());
