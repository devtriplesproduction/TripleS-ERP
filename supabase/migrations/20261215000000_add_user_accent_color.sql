-- ==============================================================================
-- 20261215000000_add_user_accent_color.sql
-- Per-user UI accent color preference with strict DB-level validation and RLS.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_ui_preferences (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    accent_color TEXT NOT NULL DEFAULT 'default'
        CHECK (
            accent_color IN ('default', 'blue', 'emerald', 'violet', 'amber', 'rose', 'cyan', 'indigo')
            OR accent_color ~ '^#[0-9A-Fa-f]{6}$'
        ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE public.user_ui_preferences ENABLE ROW LEVEL SECURITY;

-- Users can view their own UI preferences
DROP POLICY IF EXISTS "Users can view own ui preferences" ON public.user_ui_preferences;
CREATE POLICY "Users can view own ui preferences"
    ON public.user_ui_preferences
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Users can insert their own UI preferences
DROP POLICY IF EXISTS "Users can insert own ui preferences" ON public.user_ui_preferences;
CREATE POLICY "Users can insert own ui preferences"
    ON public.user_ui_preferences
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- Users can update their own UI preferences
DROP POLICY IF EXISTS "Users can update own ui preferences" ON public.user_ui_preferences;
CREATE POLICY "Users can update own ui preferences"
    ON public.user_ui_preferences
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Automatically update updated_at on modification
CREATE OR REPLACE FUNCTION public.set_user_ui_preferences_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_ui_preferences_updated_at ON public.user_ui_preferences;
CREATE TRIGGER trg_user_ui_preferences_updated_at
    BEFORE UPDATE ON public.user_ui_preferences
    FOR EACH ROW
    EXECUTE FUNCTION public.set_user_ui_preferences_updated_at();
