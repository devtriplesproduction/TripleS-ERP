-- Migration: Normalize Rulebook into one policy record (company_rules) with many versions (company_rule_versions)
-- Merges any duplicate company_rules rows sharing the same title into one policy with multiple versions,
-- preserving dates, content, status, and employee acknowledgments.

CREATE TABLE IF NOT EXISTS public.company_rule_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id UUID NOT NULL REFERENCES public.company_rules(id) ON DELETE CASCADE,
    version_number TEXT NOT NULL,
    content TEXT NOT NULL,
    effective_date DATE,
    published_at TIMESTAMPTZ,
    status rulebook_status NOT NULL DEFAULT 'Draft',
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(policy_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_company_rule_versions_policy_created
    ON public.company_rule_versions(policy_id, created_at DESC);

ALTER TABLE public.company_rule_versions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'company_rule_versions'
          AND policyname = 'Allow public full access to company_rule_versions'
    ) THEN
        CREATE POLICY "Allow public full access to company_rule_versions"
            ON public.company_rule_versions
            FOR ALL
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;

ALTER TABLE public.company_rules
    ADD COLUMN IF NOT EXISTS current_version_id UUID REFERENCES public.company_rule_versions(id) ON DELETE SET NULL;

ALTER TABLE public.employee_rule_acknowledgements
    ADD COLUMN IF NOT EXISTS version_id UUID REFERENCES public.company_rule_versions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_employee_rule_ack_version_id
    ON public.employee_rule_acknowledgements(version_id);

-- Backfill & merge duplicate cards sharing a title
DO $$
DECLARE
    grp RECORD;
    row_rec RECORD;
    canonical_id UUID;
    inserted_version_id UUID;
    latest_version_rec RECORD;
BEGIN
    -- Only backfill if company_rule_versions has no rows yet
    IF EXISTS (SELECT 1 FROM public.company_rule_versions LIMIT 1) THEN
        RETURN;
    END IF;

    FOR grp IN
        SELECT LOWER(TRIM(title)) AS norm_title
        FROM public.company_rules
        GROUP BY LOWER(TRIM(title))
    LOOP
        -- Pick canonical policy row: highest version (major, minor), then latest published_at/created_at
        SELECT id INTO canonical_id
        FROM public.company_rules
        WHERE LOWER(TRIM(title)) = grp.norm_title
        ORDER BY
            COALESCE(NULLIF(split_part(version, '.', 1), ''), '1')::INTEGER DESC,
            COALESCE(NULLIF(split_part(version, '.', 2), ''), '0')::INTEGER DESC,
            COALESCE(published_at, created_at) DESC,
            created_at DESC
        LIMIT 1;

        -- Insert a version row for every existing card in this title group
        FOR row_rec IN
            SELECT *
            FROM public.company_rules
            WHERE LOWER(TRIM(title)) = grp.norm_title
            ORDER BY created_at ASC
        LOOP
            INSERT INTO public.company_rule_versions (
                policy_id,
                version_number,
                content,
                effective_date,
                published_at,
                status,
                created_by,
                created_at
            )
            VALUES (
                canonical_id,
                COALESCE(NULLIF(TRIM(row_rec.version), ''), '1.0'),
                row_rec.description,
                row_rec.effective_date,
                row_rec.published_at,
                row_rec.status,
                row_rec.created_by,
                row_rec.created_at
            )
            ON CONFLICT (policy_id, version_number) DO NOTHING
            RETURNING id INTO inserted_version_id;

            IF inserted_version_id IS NULL THEN
                SELECT id INTO inserted_version_id
                FROM public.company_rule_versions
                WHERE policy_id = canonical_id
                  AND version_number = COALESCE(NULLIF(TRIM(row_rec.version), ''), '1.0')
                LIMIT 1;
            END IF;

            -- Re-point acknowledgments from duplicate rule_id to canonical_id and link version_id
            IF row_rec.id <> canonical_id THEN
                -- Remove any duplicate ack that would violate UNIQUE(employee_id, rule_id, version)
                DELETE FROM public.employee_rule_acknowledgements old_ack
                WHERE old_ack.rule_id = row_rec.id
                  AND EXISTS (
                      SELECT 1 FROM public.employee_rule_acknowledgements existing_ack
                      WHERE existing_ack.employee_id = old_ack.employee_id
                        AND existing_ack.rule_id = canonical_id
                        AND existing_ack.version = old_ack.version
                  );

                UPDATE public.employee_rule_acknowledgements
                SET rule_id = canonical_id,
                    version_id = inserted_version_id
                WHERE rule_id = row_rec.id;
            ELSE
                UPDATE public.employee_rule_acknowledgements
                SET version_id = inserted_version_id
                WHERE rule_id = canonical_id
                  AND version = COALESCE(NULLIF(TRIM(row_rec.version), ''), '1.0')
                  AND version_id IS NULL;
            END IF;
        END LOOP;

        -- Link canonical policy's current_version_id to its latest version
        SELECT * INTO latest_version_rec
        FROM public.company_rule_versions
        WHERE policy_id = canonical_id
        ORDER BY
            COALESCE(NULLIF(split_part(version_number, '.', 1), ''), '1')::INTEGER DESC,
            COALESCE(NULLIF(split_part(version_number, '.', 2), ''), '0')::INTEGER DESC,
            COALESCE(published_at, created_at) DESC
        LIMIT 1;

        IF latest_version_rec.id IS NOT NULL THEN
            UPDATE public.company_rules
            SET current_version_id = latest_version_rec.id,
                description = latest_version_rec.content,
                version = latest_version_rec.version_number,
                status = latest_version_rec.status,
                published_at = latest_version_rec.published_at,
                effective_date = latest_version_rec.effective_date,
                created_by = latest_version_rec.created_by
            WHERE id = canonical_id;
        END IF;

        -- Delete merged duplicate policy rows
        DELETE FROM public.company_rules
        WHERE LOWER(TRIM(title)) = grp.norm_title
          AND id <> canonical_id;
    END LOOP;
END $$;

