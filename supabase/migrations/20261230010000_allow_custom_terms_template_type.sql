-- ==============================================================================
-- Migration: 20261230010000_allow_custom_terms_template_type.sql
-- Description: Allow user-created custom template types in accounting_terms_templates.
-- ==============================================================================

ALTER TABLE public.accounting_terms_templates
    DROP CONSTRAINT IF EXISTS accounting_terms_templates_type_check;
