-- ==============================================================================
-- Migration: 20261230020000_ensure_invoice_numbering_rpc_and_unique.sql
-- Description: Provide dedicated next_invoice_number(p_date DATE) RPC wrapper
--              and guarantee UNIQUE(invoice_number) on public.accounting_invoices.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.next_invoice_number(
    p_date DATE DEFAULT CURRENT_DATE
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN public.next_accounting_document_number('INVOICE', p_date);
END;
$$;

DO $$
BEGIN
    IF to_regclass('public.accounting_invoices') IS NOT NULL
       AND NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON c.conrelid = t.oid
        JOIN pg_namespace n ON t.relnamespace = n.oid
        WHERE n.nspname = 'public'
          AND t.relname = 'accounting_invoices'
          AND c.contype = 'u'
          AND c.conkey = ARRAY[
              (
                  SELECT attnum
                  FROM pg_attribute
                  WHERE attrelid = t.oid AND attname = 'invoice_number'
              )
          ]
    ) THEN
        ALTER TABLE public.accounting_invoices
            ADD CONSTRAINT accounting_invoices_invoice_number_key UNIQUE (invoice_number);
    END IF;
END $$;
