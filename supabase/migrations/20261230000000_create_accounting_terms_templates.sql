-- ==============================================================================
-- Migration: 20261230000000_create_accounting_terms_templates.sql
-- Description: Reusable Terms & Conditions templates for Accounting Settings
--              and Invoice Creation / Editing.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.accounting_terms_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'PAYMENT' CHECK (
        type IN ('PAYMENT', 'DELIVERY', 'TAX', 'RETAINER', 'MILESTONE', 'GENERAL', 'CUSTOM')
    ),
    content TEXT NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounting_terms_templates_active
    ON public.accounting_terms_templates (is_active, is_default DESC, created_at ASC);

ALTER TABLE public.accounting_terms_templates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_terms_templates' AND policyname = 'Allow authenticated read accounting_terms_templates'
    ) THEN
        CREATE POLICY "Allow authenticated read accounting_terms_templates"
            ON public.accounting_terms_templates FOR SELECT TO authenticated USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_terms_templates' AND policyname = 'Allow authenticated insert accounting_terms_templates'
    ) THEN
        CREATE POLICY "Allow authenticated insert accounting_terms_templates"
            ON public.accounting_terms_templates FOR INSERT TO authenticated WITH CHECK (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_terms_templates' AND policyname = 'Allow authenticated update accounting_terms_templates'
    ) THEN
        CREATE POLICY "Allow authenticated update accounting_terms_templates"
            ON public.accounting_terms_templates FOR UPDATE TO authenticated USING (true);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'accounting_terms_templates' AND policyname = 'Allow authenticated delete accounting_terms_templates'
    ) THEN
        CREATE POLICY "Allow authenticated delete accounting_terms_templates"
            ON public.accounting_terms_templates FOR DELETE TO authenticated USING (true);
    END IF;
END $$;

-- Seed starter templates only when table is empty
INSERT INTO public.accounting_terms_templates (name, type, content, is_default, is_active)
SELECT v.name, v.type, v.content, v.is_default, v.is_active
FROM (
    VALUES
        (
            'Payment Terms (15 Days)',
            'PAYMENT',
            E'1. Payment is due within 15 days of invoice date.\n2. Please mention the invoice number in the bank transfer reference / remarks.',
            TRUE,
            TRUE
        ),
        (
            'Late Fee & Dispute Clause',
            'GENERAL',
            'Delayed payments beyond 30 days are subject to 1.5% interest per month. Any billing discrepancy must be reported within 7 days of invoice receipt.',
            FALSE,
            TRUE
        ),
        (
            'Milestone Payment Terms',
            'MILESTONE',
            'Deliverables and project milestones will proceed upon receipt of the scheduled milestone payment. Source files are released upon full settlement.',
            FALSE,
            TRUE
        ),
        (
            'Retainer Billing Terms',
            'RETAINER',
            'Monthly retainer fee is billed in advance on the 1st of each billing cycle. Unused hours or deliverables do not roll over unless agreed in writing.',
            FALSE,
            TRUE
        )
) AS v(name, type, content, is_default, is_active)
WHERE NOT EXISTS (SELECT 1 FROM public.accounting_terms_templates);
